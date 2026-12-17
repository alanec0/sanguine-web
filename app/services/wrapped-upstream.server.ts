import * as path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import fsExtra from 'fs-extra';
import { getGuildRoleHolderIds } from '~/services/discord-admin-service.server';
import {
  getAdminBingo,
  getAdminBingos,
  getLatestAdminRace,
} from '~/services/events-admin-service.server';
import type { IRsnOwners } from '~/services/member-lookup.server';
import {
  getClogCategories,
  getClogItemNames,
  getGroupCollectionLog,
  getPlayerCollectionLog,
} from '~/services/temple-api-service.server';
import {
  COMPETITION_SETTLE_MS,
  getClanFromWom,
  getCompetitionById,
  getCompetitions,
  getGroupActivity,
  getGroupBulkGains,
  GROUP_ACTIVITY_PAGE,
  requireWomKey,
} from '~/services/wom-api-service.server';
import {
  normalizeRsn,
  type ITemplePlayerClogItem,
} from '~/utils/collection-log';
import { resolveClogItemData } from '~/utils/collection-log.server';
import {
  creditCompetitions,
  creditGains,
  creditRoleChanges,
  type IWrappedCollectionLog,
  type IWrappedCompetition,
  type IWomRoleChange,
  type IWrappedGain,
  type IWrappedPet,
  type IWrappedRole,
  type IWrappedRoleChange,
  type IWrappedTeamEvent,
  type IWrappedWindow,
} from '~/utils/wrapped.server';

/**
 * What the Wrapped compile asks Wise Old Man and TempleOSRS. Both are volunteer-run, so every
 * answer is kept on disk and a compile asks only for what it does not hold; `refresh` asks
 * again anyway.
 */
const CACHE_DIR = path.resolve('.wrapped/cache');
const TEMPLE_PAUSE_MS = 2_000;
// Wise Old Man allows a keyed client 100 requests a minute; this is 30
const WOM_PAUSE_MS = 2_000;
const WOM_BACKOFF_MS = 60_000;
const STANDINGS = 'wom-competition-standings';
const ROLE_CHANGES = 'wom-role-changes';

interface IKept<T> {
  askedAt: string;
  data: T;
}

const fileOf = (name: string) => path.join(CACHE_DIR, `${name}.json`);

const readAnswer = async <T>(name: string): Promise<IKept<T> | undefined> => {
  if (!(await fsExtra.pathExists(fileOf(name)))) return undefined;
  return fsExtra.readJson(fileOf(name));
};

const readKept = async <T>(name: string): Promise<T | undefined> => {
  const kept = await readAnswer<T>(name);
  if (kept) console.log(`${name}: kept from ${kept.askedAt}`);
  return kept?.data;
};

const keep = async <T>(name: string, data: T) => {
  const answer: IKept<T> = { askedAt: new Date().toISOString(), data };
  await fsExtra.outputJson(fileOf(name), answer);
};

const keptOrAsked = async <T>(
  name: string,
  refresh: boolean,
  ask: () => Promise<T>,
): Promise<T> => {
  const kept = refresh ? undefined : await readKept<T>(name);
  if (kept !== undefined) return kept;
  const data = await ask();
  await keep(name, data);
  console.log(`${name}: asked for now`);
  return data;
};

/** Told to slow down, the compile waits out Wise Old Man's minute and asks once more. */
const askPatiently = <T>(ask: () => Promise<T>): Promise<T> =>
  ask().catch(async (error: unknown) => {
    if (!(error instanceof Error && error.name === 'RateLimitError')) {
      throw error;
    }
    console.log('Wise Old Man says too many requests: waiting a minute');
    await pause(WOM_BACKOFF_MS);
    return ask();
  });

/** A year still running is measured up to now. */
const measuredUntil = (window: IWrappedWindow, now: string) =>
  now < window.to ? now : window.to;

/**
 * The day a kept answer is named for. A closed window's is marked: its last evening in clan
 * time is the same UTC day, and an answer from then is short of the year's last hours.
 */
const keptDay = (window: IWrappedWindow, now: string) =>
  now < window.to ? now.slice(0, 10) : `${window.to.slice(0, 10)}_closed`;

/**
 * The Discord ids holding the guest role: in the server, no longer in the clan. One read of the
 * server's member list, kept for the day; with no `GUEST_ROLE_ID` nobody is taken for one.
 */
export const loadGuests = async (
  window: IWrappedWindow,
  now: string,
  refresh: boolean,
): Promise<string[]> => {
  const roleId = process.env.GUEST_ROLE_ID;
  if (!roleId) {
    console.log('GUEST_ROLE_ID is not set: nobody is taken for a guest');
    return [];
  }
  return keptOrAsked(`discord-guests_${keptDay(window, now)}`, refresh, () =>
    getGuildRoleHolderIds(roleId),
  );
};

/** Every member's Wise Old Man gains over the window: the whole clan is one request. */
export const loadMemberGains = async (
  window: IWrappedWindow,
  now: string,
  refresh: boolean,
  { discordIdByRsn, nameByRsn, roster }: IRsnOwners,
): Promise<IWrappedGain[]> => {
  const until = measuredUntil(window, now);
  const accounts = await keptOrAsked(
    `wom-gains_${window.from.slice(0, 10)}_${keptDay(window, now)}`,
    refresh,
    () => getGroupBulkGains(new Date(window.from), new Date(until)),
  );
  return creditGains(
    accounts,
    discordIdByRsn,
    new Map(roster.map(user => [user.discordId, user.nickname ?? ''])),
    nameByRsn,
  );
};

const roleChangesAfter = async (
  since: string,
  offset = 0,
): Promise<IWomRoleChange[]> => {
  const page = await askPatiently(() => getGroupActivity(offset));
  const fresh = page.filter(change => change.at > since);
  if (fresh.length < page.length || page.length < GROUP_ACTIVITY_PAGE) {
    return fresh;
  }
  await pause(WOM_PAUSE_MS);
  return [
    ...fresh,
    ...(await roleChangesAfter(since, offset + GROUP_ACTIVITY_PAGE)),
  ];
};

/**
 * The role changes of members' main accounts since the window opened, from the clan's
 * activity log on Wise Old Man. The log comes 50 entries a request, so a year of it is about
 * 20 requests; it is kept, and a later compile asks only for what came after the newest kept.
 */
export const loadRoleChanges = async (
  window: IWrappedWindow,
  now: string,
  refresh: boolean,
  { roster }: IRsnOwners,
): Promise<IWrappedRoleChange[]> => {
  // Named for where it starts, so a window that opens earlier asks for its own
  const name = `${ROLE_CHANGES}_${window.from.slice(0, 10)}`;
  const kept =
    (refresh ? undefined : await readKept<IWomRoleChange[]>(name)) ?? [];
  const since = kept[0]?.at ?? window.from;
  const fresh =
    since < measuredUntil(window, now) ? await roleChangesAfter(since) : [];
  if (fresh.length > 0) {
    await keep(name, [...fresh, ...kept]);
    console.log(`${name}: ${fresh.length} new`);
  }
  return creditRoleChanges(
    [...fresh, ...kept],
    new Map(
      roster.map(user => [normalizeRsn(user.nickname ?? ''), user.discordId]),
    ),
  );
};

/**
 * The role each member's main account holds on Wise Old Man now: one request for the whole
 * clan, kept for the day.
 */
export const loadRoles = async (
  window: IWrappedWindow,
  now: string,
  refresh: boolean,
  { roster }: IRsnOwners,
): Promise<IWrappedRole[]> => {
  const accounts = await keptOrAsked(
    `wom-roles_${keptDay(window, now)}`,
    refresh,
    async () => {
      requireWomKey();
      return (await getClanFromWom()).map(({ player, role }) => ({
        player: player.displayName,
        role,
      }));
    },
  );
  const roleOf = new Map(
    accounts.map(({ player, role }) => [normalizeRsn(player), role]),
  );
  return roster.flatMap(({ discordId, nickname }) => {
    const role = roleOf.get(normalizeRsn(nickname ?? ''));
    return role ? [{ discordId, role }] : [];
  });
};

/**
 * The clan's Wise Old Man competitions that ended in the window, with who gained in each. The
 * list is one request. The standings are one request a competition, the endpoint Wise Old Man
 * asked the site to go easy on, so they are asked only when `ask` is set, one at a time, and
 * each is kept for good: a finished competition never changes. With any of them neither kept
 * nor asked for, none are returned, since a count of half the competitions would be wrong.
 */
export const loadCompetitions = async (
  window: IWrappedWindow,
  now: string,
  { refresh, competitions: ask = false }: IUpstreamAsks,
  { discordIdByRsn }: IRsnOwners,
): Promise<IWrappedCompetition[]> => {
  const listed = await keptOrAsked(
    `wom-competitions_${keptDay(window, now)}`,
    refresh,
    async () => {
      requireWomKey();
      const competitions = await getCompetitions();
      if (!competitions) {
        throw new Error("Wise Old Man did not list the clan's competitions");
      }
      return competitions.map(({ id, title, metric, endsAt }) => ({
        id,
        title,
        metric,
        endsAt: new Date(endsAt).toISOString(),
      }));
    },
  );
  const settledBy = new Date(
    Date.parse(now) - COMPETITION_SETTLE_MS,
  ).toISOString();
  const ended = listed.filter(
    ({ endsAt }) => endsAt >= window.from && endsAt < window.to,
  );
  const finished = ended.filter(({ endsAt }) => endsAt <= settledBy);
  if (finished.length < ended.length) {
    const unsettled = ended.filter(({ endsAt }) => endsAt > settledBy);
    console.log(
      `Competitions left out until a day after they end: ${unsettled.map(({ title }) => title).join(', ')}`,
    );
  }
  // Kept through a refresh too: a finished competition never changes
  const kept = (await readKept<Record<string, string[]>>(STANDINGS)) ?? {};
  const missing = finished.filter(({ id }) => !(id in kept));
  if (missing.length > 0 && !ask) {
    console.log(
      `Competitions left out: ${missing.length} of ${finished.length} are not kept. ` +
        '--competitions asks Wise Old Man for them, one request each.',
    );
    return [];
  }

  if (missing.length > 0) {
    console.log(
      `${STANDINGS}: asking for ${missing.length}, about ${Math.ceil((missing.length * WOM_PAUSE_MS) / 60_000)} min`,
    );
  }
  // One at a time, kept after each so a run that stops midway asks for nothing twice
  const standings = await missing.reduce<Promise<Record<string, string[]>>>(
    async (earlier, { id }) => {
      const held = await earlier;
      requireWomKey();
      const { participations } = await askPatiently(() =>
        getCompetitionById(id),
      );
      const next = {
        ...held,
        [id]: participations
          .filter(({ progress }) => progress.gained > 0)
          .sort((a, b) => b.progress.gained - a.progress.gained)
          .map(({ player }) => player.displayName),
      };
      await keep(STANDINGS, next);
      await pause(WOM_PAUSE_MS);
      return next;
    },
    Promise.resolve(kept),
  );
  return creditCompetitions(
    finished.map(competition => ({
      ...competition,
      entrants: standings[competition.id] ?? [],
    })),
    discordIdByRsn,
  );
};

/**
 * The bingos and the tile race that finished inside the window, from the clan's own events
 * service, which keeps every bingo but only its latest race. Nothing is kept on disk: it is
 * ours to ask. A service that does not answer leaves them out, and the compile says so.
 */
interface IEndedEvent {
  status: string;
  endDate: string;
}

export const loadTeamEvents = async (
  window: IWrappedWindow,
): Promise<IWrappedTeamEvent[]> => {
  const finished = (event: IEndedEvent) =>
    event.status === 'COMPLETED' &&
    Date.parse(event.endDate) >= Date.parse(window.from) &&
    Date.parse(event.endDate) < Date.parse(window.to);
  try {
    const [listed, race] = await Promise.all([
      getAdminBingos(),
      getLatestAdminRace(),
    ]);
    const bingos = await Promise.all(
      listed.filter(finished).map(({ slug }) => getAdminBingo(slug)),
    );
    return [
      ...bingos.flatMap(bingo =>
        bingo
          ? [
              {
                kind: 'bingo' as const,
                name: bingo.event.name,
                endsAt: bingo.event.endDate,
                teams: bingo.standings.map(team => ({
                  name: team.name,
                  place: team.rank,
                  members: team.memberDiscordIds,
                  drops: team.approvedDrops.map(
                    drop => drop.submittedByDiscordId,
                  ),
                })),
              },
            ]
          : [],
      ),
      ...(race && finished(race.event)
        ? [
            {
              kind: 'tile-race' as const,
              name: race.event.name,
              endsAt: race.event.endDate,
              teams: race.standings.map(team => ({
                name: team.name,
                place: team.place,
                members: team.memberDiscordIds,
                drops: (team.approvedDrops ?? []).map(
                  drop => drop.submittedByDiscordId,
                ),
              })),
            },
          ]
        : []),
    ];
  } catch (error) {
    console.log(
      'Bingos and tile races left out: the events service did not answer ' +
        `(${error instanceof Error ? error.message : String(error)})`,
    );
    return [];
  }
};

/** What the compile may ask of Wise Old Man and TempleOSRS beyond what it holds. */
export interface IUpstreamAsks {
  refresh: boolean;
  /** Whether competition standings that are not kept may be asked for. */
  competitions?: boolean;
  /**
   * Whose own logs may be asked for, one request an account. Temple asks that this stays
   * small, so by default nobody's is; a log already kept on disk is read either way.
   */
  askFor?: (discordId: string) => boolean;
}

/** Temple's dates are UTC, written "2026-06-09 19:53:11". */
const templeInstant = (date: string) =>
  new Date(`${date.replace(' ', 'T')}Z`).toISOString();

/**
 * The pets, from the collection log's own page of them: one request, kept for the day like the
 * item names it is read beside.
 */
export const loadPets = async (
  window: IWrappedWindow,
  now: string,
  refresh: boolean,
): Promise<IWrappedPet[]> => {
  const day = keptDay(window, now);
  const categories = await keptOrAsked(
    `temple-categories_${day}`,
    refresh,
    getClogCategories,
  );
  const names = await keptOrAsked(
    `temple-item-names_${day}`,
    refresh,
    getClogItemNames,
  );
  return Promise.all(
    (categories.other.all_pets ?? []).map(async id => {
      const { name, icon } = await resolveClogItemData({
        id,
        name: names[id] ?? `Item ${id}`,
      });
      return { itemId: id, name, icon };
    }),
  );
};

/**
 * The collection log of every account that syncs one: totals from one clan-wide request, and
 * the date of each slot for the accounts whose own log is on disk or may be asked for.
 */
export const loadCollectionLogs = async (
  window: IWrappedWindow,
  now: string,
  { refresh, askFor }: IUpstreamAsks,
  { discordIdByRsn }: IRsnOwners,
): Promise<IWrappedCollectionLog[]> => {
  // Logs fill up by the day, so a kept answer is good for the day it was asked
  const day = keptDay(window, now);
  const [group, names] = await Promise.all([
    keptOrAsked(`temple-group-log_${day}`, refresh, getGroupCollectionLog),
    keptOrAsked(`temple-item-names_${day}`, refresh, getClogItemNames),
  ]);
  // An account's own log is good for the day too, and once the window has closed only if it
  // was asked after that
  const freshFrom = now < window.to ? day : window.to;
  const accounts = group.members.flatMap(member => {
    const discordId = discordIdByRsn.get(normalizeRsn(member.player));
    return discordId ? [{ member, discordId }] : [];
  });

  // One at a time, with a pause after each request that was really made
  return accounts.reduce<Promise<IWrappedCollectionLog[]>>(
    async (earlier, { member, discordId }) => {
      const logs = await earlier;
      const name = `temple-log_${normalizeRsn(member.player).replaceAll(' ', '_')}`;
      const asking = askFor?.(discordId) ?? false;
      const kept = await readAnswer<ITemplePlayerClogItem[]>(name);
      // Asked again only where that is allowed: an older answer misses the slots filled since
      const stale = refresh || (kept?.askedAt ?? '') < freshFrom;
      const items =
        (asking && stale ? undefined : kept?.data) ??
        (asking
          ? await keptOrAsked(name, true, async () => {
              const log = await getPlayerCollectionLog(member.player);
              await pause(TEMPLE_PAUSE_MS);
              return log;
            })
          : undefined);
      return [
        ...logs,
        {
          discordId,
          slots: member.total_collections_finished,
          of: group.total_collections_available,
          firstSync: templeInstant(member.first_sync),
          ...(items && {
            items: await Promise.all(
              items.map(async ({ id, date }) => {
                const { name, icon } = await resolveClogItemData({
                  id,
                  name: names[id] ?? `Item ${id}`,
                });
                return {
                  itemId: id,
                  name,
                  icon,
                  at: new Date(date * 1000).toISOString(),
                };
              }),
            ),
          }),
        },
      ];
    },
    Promise.resolve([]),
  );
};
