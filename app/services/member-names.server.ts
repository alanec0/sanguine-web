import { cleanNickname } from '~/services/sanguine-service.server';
import {
  getGuildMemberNames,
  HOME_GUILD_ID,
} from '~/services/discord-admin-service.server';
import type { IAdminBingo } from '~/services/events-admin-service.server';
import { getNicknames } from '~/data/nicknames';
import { createCachedFetcher } from '~/utils/cached-fetcher';

// A page that refreshes itself asks for the same names every time, so the clan's
// whole (short) list is read once a minute, not a slice of it on every view
const readNicknames = createCachedFetcher(
  'clan-nicknames',
  async (): Promise<Record<string, string>> =>
    Object.fromEntries(
      (await getNicknames())
        .filter(row => row.nickname)
        .map(row => [row.discordId, cleanNickname(row.nickname)]),
    ),
  { ttlMs: 60_000 },
);

/** Clan nicknames by Discord id; an id the clan has no record of is left out. */
const getClanNicknames = async (
  discordIds: string[],
): Promise<Record<string, string>> => {
  if (discordIds.length === 0) {
    return {};
  }
  const all = await readNicknames('all');
  return Object.fromEntries(
    discordIds.flatMap(id => (all[id] ? [[id, all[id]]] : [])),
  );
};

// Each Discord lookup is its own request (cached per member afterwards), so one
// page view never fans out further than this.
const MAX_DISCORD_LOOKUPS = 25;

/**
 * Display names for Discord ids: the clan nickname where the clan database has
 * one, otherwise what the member is called in the Discord server. Ids that
 * resolve to neither are left out.
 */
export const getMemberNameMap = async (
  discordIds: string[],
): Promise<Record<string, string>> => {
  // Names are decoration: a clan database hiccup must not take the page down
  const nicknames = await getClanNicknames(discordIds).catch(
    (): Record<string, string> => ({}),
  );
  const unnamed = discordIds
    .filter(id => !nicknames[id])
    .slice(0, MAX_DISCORD_LOOKUPS);
  const discordNames =
    unnamed.length > 0
      ? await getGuildMemberNames(unnamed).catch(
          (): Record<string, string> => ({}),
        )
      : {};
  return {
    ...Object.fromEntries(
      Object.entries(discordNames).map(([id, name]) => [
        id,
        cleanNickname(name),
      ]),
    ),
    ...nicknames,
  };
};

export interface IBingoPeople {
  nameByDiscordId: Record<string, string>;
  /**
   * Players the clan has no record of (another clan's, in a multi-clan bingo).
   * They have no profile to link to, and their Discord ids must not reach a browser.
   */
  guestIds: Set<string>;
}

/**
 * Who the people in a bingo are. In Sanguine's own bingo everyone is a member
 * and resolves as `getMemberNameMap`. Where teams are Discord roles, or the
 * bingo runs in another server, the players come from several clans, so the
 * in-game name each gave when joining is the name, and anyone without a clan
 * nickname is a guest.
 */
export const getBingoPeople = async (
  bingo: IAdminBingo | null,
  discordIds: string[],
): Promise<IBingoPeople> => {
  // Names from Sanguine's Discord server are for a bingo that runs in it
  const inHomeServer = !bingo || bingo.event.guildId === HOME_GUILD_ID;
  if (inHomeServer && !bingo?.event.rosterFromRoles) {
    return {
      nameByDiscordId: await getMemberNameMap(discordIds),
      guestIds: new Set(),
    };
  }
  // No record, or no answer from the clan database: a guest either way
  const nicknames = await getClanNicknames(discordIds).catch(
    (): Record<string, string> => ({}),
  );
  const joinedAs: Record<string, string> = Object.assign(
    {},
    ...bingo.standings.map(standing => standing.memberNames ?? {}),
  );
  return {
    nameByDiscordId: { ...nicknames, ...joinedAs },
    guestIds: new Set(discordIds.filter(id => !nicknames[id])),
  };
};
