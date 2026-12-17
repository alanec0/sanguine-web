import { getLevel, isBoss as isKnownBoss, isSkill } from '@wise-old-man/utils';
import type { IPersonalBest } from '~/data/personal-bests';
import type { IRaidCompletion } from '~/data/raid-completions';
import type { ISanguineUser } from '~/data/user';
import { TFA_METRIC } from '~/utils/clan-firsts';
import {
  capeRankForPoints,
  isCapeRank,
  isGivenRank,
  isWinnerRank,
} from '~/utils/clan-ranks';
import { normalizeRsn } from '~/utils/collection-log';
import { gameCase } from '~/utils/competition-images';
import dayjs from '~/utils/dayjs';
import { RAID_METRICS } from '~/utils/engagement';
import { EVENTS_EXCLUDED_DISCORD_IDS } from '~/utils/events-config';
import { itemKey } from '~/utils/item-match';
import { wikiItemIconUrl, type OSRSItem } from '~/utils/osrs-item';
import {
  buildUserCategoryBests,
  heldByCurrentMembers,
} from '~/utils/personal-bests';
import { isClanPointAudit } from '~/utils/point-types';
import { PODIUM_PLACES } from '~/utils/wrapped-placings';
import { toTitleCase } from '~/utils/string-helpers';

/**
 * Sanguine Wrapped: one member's year, and the clan's, worked out from the bot's records.
 * Everything here is pure. `npm run wrapped:build` reads the rows, calls `buildWrapped` and
 * stores what it returns; the pages only ever read that.
 */

/** Days and months are the clan's own, the same clock the bot's leaderboards run on. */
const CLAN_TIME_ZONE = 'America/New_York';

/** The period a Wrapped covers: instants, `from` included and `to` not. */
export interface IWrappedWindow {
  year: number;
  from: string;
  to: string;
}

export const yearWindow = (year: number): IWrappedWindow => ({
  year,
  from: dayjs.tz(`${year}-01-01`, CLAN_TIME_ZONE).toISOString(),
  to: dayjs.tz(`${year + 1}-01-01`, CLAN_TIME_ZONE).toISOString(),
});

// ---- What goes in: the bot's rows, narrowed to the fields read here ----

export interface IWrappedAudit {
  createdAt: string;
  destinationDiscordId: string;
  pointsGiven: number;
  type: string;
  itemId: number | null;
  itemName: string | null;
  bossName: string | null;
  competitionTitle: string | null;
  placement: number | null;
}

export interface IWrappedSpin {
  id: string;
  discordId: string;
  task: { bossMetric: string; bossDisplayName: string };
  spinType: string;
  spunAt: string;
  completion: { completedAt: string } | null;
}

export interface IWrappedBounty {
  task: { bossDisplayName: string };
  claims: {
    discordId: string;
    itemName: string;
    rewardClanPoints: number;
    claimedAt: string;
  }[];
}

/** One account's change on one Wise Old Man metric over the window, credited to its member. */
export interface IWrappedGain {
  discordId: string;
  /** The account's name, as the clan has it written. */
  account: string;
  /** The member's own account, not an alt: a level is only ever the main's. */
  main: boolean;
  metric: string;
  gained: number;
  start: number;
  end: number;
}

/** Wise Old Man's bulk gains for one account, narrowed to the fields read here. */
export interface IWomAccountGains {
  displayName: string;
  gains: Omit<IWrappedGain, 'discordId' | 'account' | 'main'>[];
}

/**
 * Credits each tracked account's gains to the member who owns its name, as a nickname or a
 * registered alt. An account nobody on the roster owns is left out.
 */
export const creditGains = (
  accounts: readonly IWomAccountGains[],
  discordIdByRsn: ReadonlyMap<string, string>,
  nicknameOf: ReadonlyMap<string, string>,
  nameByRsn: ReadonlyMap<string, string>,
): IWrappedGain[] =>
  accounts.flatMap(({ displayName, gains }) => {
    const rsn = normalizeRsn(displayName);
    const discordId = discordIdByRsn.get(rsn);
    if (!discordId) return [];
    const main = normalizeRsn(nicknameOf.get(discordId) ?? '') === rsn;
    return gains.map(gain => ({
      ...gain,
      discordId,
      // Wise Old Man often has a name in lowercase
      account: nameByRsn.get(rsn) ?? displayName,
      main,
    }));
  });

/** A finished competition of the clan's on Wise Old Man: the accounts that gained in it, by place. */
export interface IWomCompetitionResult {
  id: number;
  title: string;
  metric: string;
  endsAt: string;
  entrants: string[];
}

/** The same with each place credited to the member who owns its account; null where nobody does. */
export interface IWrappedCompetition
  extends Omit<IWomCompetitionResult, 'entrants'> {
  entrants: (string | null)[];
}

export const creditCompetitions = (
  results: readonly IWomCompetitionResult[],
  discordIdByRsn: ReadonlyMap<string, string>,
): IWrappedCompetition[] =>
  results.map(result => ({
    ...result,
    entrants: result.entrants.map(
      name => discordIdByRsn.get(normalizeRsn(name)) ?? null,
    ),
  }));

/** An entry of the clan's Wise Old Man activity log: an account joining, leaving or changing role. */
export interface IWomRoleChange {
  player: string;
  type: 'joined' | 'left' | 'changed_role';
  role: string | null;
  previousRole: string | null;
  at: string;
}

/** The same for a member's main account, as the role before and after; null is out of the group. */
export interface IWrappedRoleChange {
  discordId: string;
  at: string;
  role: string | null;
  previousRole: string | null;
}

// Alts are given their main's role some time after it, so only a main's changes say anything
export const creditRoleChanges = (
  changes: readonly IWomRoleChange[],
  discordIdByMain: ReadonlyMap<string, string>,
): IWrappedRoleChange[] =>
  changes.flatMap(({ player, type, role, previousRole, at }) => {
    const discordId = discordIdByMain.get(normalizeRsn(player));
    if (!discordId) return [];
    // Wise Old Man gives a leaving the role that was left
    return type === 'left'
      ? [{ discordId, at, role: null, previousRole: role }]
      : [{ discordId, at, role, previousRole }];
  });

/** The role a member's main account holds on Wise Old Man. */
export interface IWrappedRole {
  discordId: string;
  role: string;
}

/**
 * The rank a member holds when it is not their points rank: staff, or Grandmaster. A week's
 * winner is told the rank they came from, which they go back to.
 */
const heldRank = (
  role: string | undefined,
  changes: readonly IWrappedRoleChange[],
) => {
  const current = role?.toLowerCase();
  const lasting =
    current && isWinnerRank(current)
      ? changes
          .filter(change => change.role === current)
          .sort(byDesc(change => Date.parse(change.at)))[0]?.previousRole
      : current;
  return lasting && isGivenRank(lasting) ? lasting : undefined;
};

// The clan's Grandmaster rank, as Wise Old Man names it
const GRANDMASTER = 'wrath';

/**
 * When a member took the Grandmaster rank, going by their role changes in the window: they
 * were promoted to it from a points rank and have not been put back on one since. Anything
 * less certain is not claimed: a year that opens with them leaving the rank (a week as a
 * competition's winner), or coming to it from anything but a points rank, may be the year of
 * someone who has held it for long.
 */
const grandmasterSince = (changes: readonly IWrappedRoleChange[]) => {
  const moves = changes
    .filter(
      ({ role, previousRole }) =>
        role === GRANDMASTER || previousRole === GRANDMASTER,
    )
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const [first] = moves;
  const last = moves.at(-1);
  return first?.role === GRANDMASTER &&
    isCapeRank(first.previousRole) &&
    last?.role &&
    !isCapeRank(last.role)
    ? first.at
    : undefined;
};

/** A finished event of the clan's that was played in teams: a bingo or a tile race. */
export interface IWrappedTeamEvent {
  kind: 'bingo' | 'tile-race';
  name: string;
  endsAt: string;
  teams: {
    name: string;
    /** Where the team finished; null for a race it did not finish. */
    place: number | null;
    members: string[];
    /** Who sent in each approved drop, one entry a drop. */
    drops: string[];
  }[];
}

/** One synced account's collection log (TempleOSRS), credited to its member. */
export interface IWrappedCollectionLog {
  discordId: string;
  /** Slots filled now, of how many the game has. */
  slots: number;
  of: number;
  /** When the account first synced. Everything it held by then is dated then, not when won. */
  firstSync: string;
  /** Every slot with the instant it was filled; absent when the account's own log was not read. */
  items?: { itemId: number; name: string; icon: string; at: string }[];
}

/** A pet of the collection log, as the pages name and draw it. */
export interface IWrappedPet {
  itemId: number;
  name: string;
  icon: string;
}

export interface IWrappedInputs {
  window: IWrappedWindow;
  /** The current roster. A member's `points` is their drop point balance now. */
  members: Pick<ISanguineUser, 'discordId' | 'points' | 'joined'>[];
  /** Every audit since the window opened. Rows after it closes only wind balances back. */
  audits: IWrappedAudit[];
  /** Names, icons and prices for the dropped items, as they stand at compile time. */
  items: ReadonlyMap<number, OSRSItem>;
  raids: IRaidCompletion[];
  spins: IWrappedSpin[];
  bounties: IWrappedBounty[];
  personalBests: IPersonalBest[];
  /** Wise Old Man gains over the window; empty when the compile ran without them. */
  gains: IWrappedGain[];
  /** Collection logs of the accounts that sync one; empty when the compile ran without them. */
  collectionLogs: IWrappedCollectionLog[];
  /** The clan's finished Wise Old Man competitions; empty when the compile ran without them. */
  competitions: IWrappedCompetition[];
  /** Finished bingos and tile races; empty when the compile ran without the events service. */
  teamEvents: IWrappedTeamEvent[];
  /** The Discord ids holding a token for the clan's API: the members taken to use the plugin. */
  pluginUsers: readonly string[];
  /** Role changes of members' main accounts; empty when the compile ran without them. */
  roleChanges: IWrappedRoleChange[];
  /** Every pet the collection log lists: which of the drops are pets. */
  pets: IWrappedPet[];
  /** The role each member's main account holds now. */
  roles: IWrappedRole[];
  /** The Discord ids holding the guest role: on the roster still, but no longer in the clan. */
  guests: readonly string[];
}

// ---- What comes out ----

/** Where a member came in one of the clan's competitions. */
export interface IWrappedFinish {
  title: string;
  metric: string;
  place: number;
  /** How many accounts gained something in it. */
  of: number;
  endsAt: string;
}

export interface IWrappedRank {
  rank: number;
  /** How many members are on that board at all. */
  of: number;
  /** Set for a guest: where they would stand, were they still in the clan. */
  guest?: true;
}

export interface IWrappedItem {
  itemId: number;
  name: string;
  icon: string;
  count: number;
  points: number;
  gp: number;
}

export interface IWrappedDrop {
  discordId: string;
  itemId: number;
  name: string;
  icon: string;
  gp: number;
  bossName: string | null;
  at: string;
}

export interface IWrappedDrops {
  count: number;
  points: number;
  gp: number;
  /** The items by the coins they came to, most first; one with no price follows, by drop points. */
  items: IWrappedItem[];
  /** The single drop worth the most gp. Absent when nothing dropped has a price. */
  biggest?: IWrappedDrop;
  bestDay: { date: string; count: number; points: number };
  /** Every month of the window, empty ones included. */
  byMonth: { month: string; count: number; points: number }[];
  /** The bosses the drops came from, by the drop points they earned. */
  bosses: { bossName: string; count: number; points: number; gp: number }[];
  /** The longest run of clan days in a row with a drop. */
  streak: number;
  /** The weekday most drops came on, 0 for Sunday. */
  weekday: number;
}

/** The year's smaller numbers from Wise Old Man, told together on one scene. */
export interface IWrappedExtras {
  clues: number;
  /** Levels gained, on the main alone. */
  levels: number;
  /** Bosses the main was not on the hiscores for when the window opened and is now. */
  newBosses: number;
  /** Efficient hours bossed and skilled, in whole hours. */
  ehb: number;
  ehp: number;
  minigames: { metric: string; gained: number }[];
}

export interface IWrappedMember {
  discordId: string;
  joined: string;
  capeRank: {
    start: string;
    end: string;
    pointsStart: number;
    pointsEnd: number;
  };
  /** The rank they hold when it is not their points rank: staff, or Grandmaster. */
  heldRank?: string;
  /**
   * The accounts the year's numbers are added up over, the main first: those that gained
   * anything on Wise Old Man. Only for a member with more than one.
   */
  accounts?: string[];
  /** Whether the member held a plugin token when the year was compiled. */
  usesPlugin: boolean;
  /** When they took the clan's Grandmaster rank, if it was in the window. */
  grandmasterSince?: string;
  drops?: IWrappedDrops;
  /** The pets among the drops. The bot's older rows name none, so `named` may hold fewer. */
  pets?: {
    count: number;
    points: number;
    /** Newest first. */
    named: (IWrappedPet & { at: string })[];
  };
  clanPoints?: {
    earned: number;
    raids: number;
    slayer: number;
    bounties: number;
    competitions: number;
    firsts: number;
    other: number;
    spentOnSkips: number;
  };
  raids?: {
    count: number;
    clanPoints: number;
    byRaid: { name: string; count: number }[];
    partners: { discordId: string; count: number }[];
    teammates: number;
    newTeammates: number;
  };
  slayer?: {
    assigned: number;
    completed: number;
    rerolls: number;
    skipPurchases: number;
    bosses: {
      metric: string;
      name: string;
      assigned: number;
      completed: number;
    }[];
  };
  personalBests?: {
    /** Approved submissions in the window. */
    set: number;
    /** Category bests set in the window, with where each stands on its board now. */
    bests: {
      categoryKey: string;
      bossName: string;
      scale: number;
      raidLevel?: number;
      timeDisplay: string;
      rank: number;
      of: number;
      at: string;
    }[];
  };
  bounties?: {
    boss: string;
    placement: number;
    itemName: string;
    clanPoints: number;
    at: string;
  }[];
  competitions?: {
    placements: {
      title: string;
      placement: number | null;
      points: number;
      at: string;
    }[];
  };
  clanFirsts?: { title: string; placement: number | null; at: string }[];
  /** The bingos and tile races the member was on a team for, oldest first. */
  teamEvents?: (Omit<IWrappedTeamEvent, 'teams'> & {
    team: string;
    place: number | null;
    /** How many teams played. */
    of: number;
    /** Approved drops the member sent in, of how many the team did. */
    drops: number;
    teamDrops: number;
  })[];
  /** The clan's Wise Old Man competitions the member gained something in. */
  entered?: {
    count: number;
    /** Their best finish, raid learner events aside; absent when those are all they were in. */
    best?: IWrappedFinish;
    /**
     * Their podium finishes in the competitions the bot paid nobody for (its own places stand
     * for the rest), raid learner events aside, best first.
     */
    podium?: IWrappedFinish[];
  };
  /** Boss kills on every account of the member's together (Wise Old Man). */
  kills?: { total: number; bosses: { metric: string; kills: number }[] };
  /** The raids among those kills, each raid and mode its own row, most run first. */
  raidKills?: { total: number; raids: { metric: string; kills: number }[] };
  /** Experience gained on every account together. */
  xp?: { total: number; skills: { metric: string; xp: number }[] };
  extras?: IWrappedExtras;
  collectionLog?: {
    slots: number;
    of: number;
    /** Slots filled inside the window; absent when the account's own log was not read. */
    gained?: number;
    /** Set when the account first synced inside the window: `gained` counts from then on. */
    since?: string;
    /** The newest of those slots. */
    latest: { itemId: number; name: string; icon: string; at: string }[];
  };
  ranks: {
    dropPoints?: IWrappedRank;
    gp?: IWrappedRank;
    pets?: IWrappedRank;
    clanPoints?: IWrappedRank;
    raids?: IWrappedRank;
    slayerTasks?: IWrappedRank;
    kills?: IWrappedRank;
    raidKills?: IWrappedRank;
    xp?: IWrappedRank;
    competitions?: IWrappedRank;
    /** Among the members who sync a log. */
    collectionLog?: IWrappedRank;
  };
}

export interface IWrappedLeader {
  discordId: string;
  value: number;
}

export interface IWrappedClan {
  members: number;
  drops?: IWrappedDrops;
  /**
   * Everyone the clan's biggest drop went to, most of them first: one item is worth the same
   * whoever gets it, so the biggest drop is rarely one member's.
   */
  biggestTo?: { discordId: string; count: number }[];
  /** Pets across the clan, and how many members got one. */
  pets?: { count: number; members: number };
  clanPoints: number;
  kills?: IWrappedMember['kills'];
  raidKills?: IWrappedMember['raidKills'];
  xp?: IWrappedMember['xp'];
  extras?: IWrappedExtras;
  teamEvents: (Omit<IWrappedTeamEvent, 'teams'> & {
    teams: number;
    drops: number;
    /** The team that finished first. */
    winner?: string;
  })[];
  /** Wise Old Man competitions that ended in the window. */
  competitions: number;
  raids: number;
  slayerTasks: number;
  personalBests: number;
  bounties: number;
  /** Members holding a plugin token. */
  pluginUsers: number;
  /** Members who sync a collection log, and the slots a log has. */
  collectionLog?: { members: number; of: number };
  /** The members who took the Grandmaster rank in the window, in the order they did. */
  grandmasters: string[];
  leaders: Record<keyof IWrappedMember['ranks'], IWrappedLeader[]>;
}

export interface IWrapped {
  clan: IWrappedClan;
  members: IWrappedMember[];
}

// ---- Small tools ----

const ITEM_LIMIT = 40;
const TOP = 5;
const LEADERS = 3;

const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0);

const groupBy = <T, K>(rows: readonly T[], keyOf: (row: T) => K): Map<K, T[]> =>
  rows.reduce((groups, row) => {
    const key = keyOf(row);
    return groups.set(key, [...(groups.get(key) ?? []), row]);
  }, new Map<K, T[]>());

/** Highest first on each key in turn. */
const byDesc =
  <T>(...keys: ((row: T) => number)[]) =>
  (a: T, b: T): number =>
    keys.reduce((order, key) => order || key(b) - key(a), 0);

const tally = <K>(keys: readonly K[]): { key: K; count: number }[] =>
  [...groupBy(keys, key => key)]
    .map(([key, group]) => ({ key, count: group.length }))
    .sort(byDesc(row => row.count));

const clanDay = (iso: string): string =>
  dayjs(iso).tz(CLAN_TIME_ZONE).format('YYYY-MM-DD');

const monthsIn = ({ from, to }: IWrappedWindow): string[] => {
  const start = dayjs(from).tz(CLAN_TIME_ZONE).startOf('month');
  const last = dayjs(to).subtract(1, 'millisecond').tz(CLAN_TIME_ZONE);
  return Array.from({ length: last.diff(start, 'month') + 1 }, (_, index) =>
    start.add(index, 'month').format('YYYY-MM'),
  );
};

// ---- Sections ----

// A drop of an item new to the points sheet carries no id yet (the bot writes 0), only its name.
const itemOf = (
  { itemId, itemName }: IWrappedAudit,
  items: ReadonlyMap<number, OSRSItem>,
): OSRSItem | undefined =>
  (itemId ? items.get(itemId) : undefined) ??
  (itemName
    ? { id: 0, name: toTitleCase(itemName), icon: wikiItemIconUrl(itemName) }
    : undefined);

const DAY_MS = 24 * 60 * 60 * 1000;
// The bot pays a weekly competition's places when it ends, within the hour
const WIN_PAID_MS = 2 * DAY_MS;

/** The longest run of dates ("2026-03-09") that follow one another a day apart. */
const longestRun = (dates: readonly string[]): number =>
  [...dates].sort().reduce(
    ({ best, run, last }, date) => {
      const next = Date.parse(date) - last === DAY_MS ? run + 1 : 1;
      return { best: Math.max(best, next), run: next, last: Date.parse(date) };
    },
    { best: 0, run: 0, last: Number.NaN },
  ).best;

const summarizeDrops = (
  drops: readonly IWrappedAudit[],
  items: ReadonlyMap<number, OSRSItem>,
  months: readonly string[],
): IWrappedDrops | undefined => {
  if (drops.length === 0) return undefined;

  const priced = drops.map(drop => {
    const item = itemOf(drop, items);
    return { drop, item, gp: item?.price ?? 0 };
  });
  const known = priced.flatMap(row =>
    row.item ? [{ ...row, item: row.item }] : [],
  );
  const days = [...groupBy(drops, drop => clanDay(drop.createdAt))].map(
    ([date, day]) => ({
      date,
      count: day.length,
      points: sum(day.map(drop => drop.pointsGiven)),
    }),
  );
  const [bestDay] = [...days].sort(
    byDesc(
      day => day.points,
      day => day.count,
    ),
  );
  const [biggest] = known
    .filter(({ gp }) => gp > 0)
    .sort(byDesc(({ gp }) => gp));
  const [[weekday]] = [
    ...groupBy(days, day => new Date(day.date).getUTCDay()),
  ].sort(byDesc(([, onDay]) => sum(onDay.map(day => day.count))));

  return {
    count: drops.length,
    points: sum(drops.map(drop => drop.pointsGiven)),
    gp: sum(known.map(({ gp }) => gp)),
    items: [...groupBy(known, ({ item }) => item.name).values()]
      .map(group => ({
        itemId: group[0].item.id,
        name: group[0].item.name,
        icon: group[0].item.icon,
        count: group.length,
        points: sum(group.map(({ drop }) => drop.pointsGiven)),
        gp: sum(group.map(({ gp }) => gp)),
      }))
      .sort(
        byDesc(
          item => item.gp,
          item => item.points,
        ),
      )
      .slice(0, ITEM_LIMIT),
    ...(biggest && {
      biggest: {
        discordId: biggest.drop.destinationDiscordId,
        itemId: biggest.item.id,
        name: biggest.item.name,
        icon: biggest.item.icon,
        gp: biggest.gp,
        bossName: biggest.drop.bossName,
        at: biggest.drop.createdAt,
      },
    }),
    bestDay,
    streak: longestRun(days.map(day => day.date)),
    weekday,
    byMonth: months.map(month => {
      const inMonth = days.filter(day => day.date.startsWith(month));
      return {
        month,
        count: sum(inMonth.map(day => day.count)),
        points: sum(inMonth.map(day => day.points)),
      };
    }),
    bosses: [...groupBy(priced, ({ drop }) => drop.bossName)]
      .flatMap(([bossName, group]) =>
        bossName === null
          ? []
          : [
              {
                bossName,
                count: group.length,
                points: sum(group.map(({ drop }) => drop.pointsGiven)),
                gp: sum(group.map(({ gp }) => gp)),
              },
            ],
      )
      .sort(
        byDesc(
          boss => boss.points,
          boss => boss.count,
        ),
      )
      .slice(0, TOP),
  };
};

// What the bot's points sheet pays for a pet
const PET_POINTS = 10;

const summarizePets = (
  drops: readonly IWrappedAudit[],
  pets: readonly IWrappedPet[],
): IWrappedMember['pets'] => {
  const byId = new Map(pets.map(pet => [pet.itemId, pet]));
  const byName = new Map(pets.map(pet => [pet.name.toLowerCase(), pet]));
  const petOf = ({ itemId, itemName }: IWrappedAudit) =>
    (itemId ? byId.get(itemId) : undefined) ??
    (itemName ? byName.get(itemName.trim().toLowerCase()) : undefined);
  const named = drops.flatMap(drop => {
    const pet = petOf(drop);
    return pet ? [{ drop, pet }] : [];
  });
  // Until the bot learnt pets' names it stored one as item 0, as it did any item with no id yet
  const unnamed = drops.filter(
    drop =>
      drop.itemId === 0 && !drop.itemName && drop.pointsGiven === PET_POINTS,
  );
  const all = [...named.map(({ drop }) => drop), ...unnamed];
  return all.length === 0
    ? undefined
    : {
        count: all.length,
        points: sum(all.map(drop => drop.pointsGiven)),
        named: named
          .map(({ drop, pet }) => ({ ...pet, at: drop.createdAt }))
          .sort(byDesc(pet => Date.parse(pet.at))),
      };
};

const summarizeClanPoints = (
  audits: readonly IWrappedAudit[],
): IWrappedMember['clanPoints'] => {
  const paid = (type: string) =>
    sum(audits.filter(a => a.type === type).map(a => a.pointsGiven));
  const spentOnSkips = -paid('BOSS_WHEEL_SKIP_PURCHASE');
  const earned = sum(audits.map(a => a.pointsGiven)) + spentOnSkips;
  return earned === 0 && spentOnSkips === 0
    ? undefined
    : {
        earned,
        raids: paid('GROUP_RAID'),
        slayer: paid('BOSS_WHEEL_CLAN'),
        bounties: paid('BOUNTY'),
        competitions: paid('COMPETITION'),
        firsts: paid('CLAN_FIRST'),
        other: paid('CLAN_MANUAL'),
        spentOnSkips,
      };
};

const summarizeRaids = (
  discordId: string,
  raids: readonly IRaidCompletion[],
): IWrappedMember['raids'] => {
  if (raids.length === 0) return undefined;
  const awards = raids.flatMap(raid =>
    raid.awards.filter(award => award.discordId === discordId),
  );
  const partners = raids.flatMap(raid =>
    raid.participantDiscordIds.filter(id => id !== discordId),
  );
  return {
    count: raids.length,
    clanPoints: sum(awards.map(award => award.totalPoints)),
    byRaid: tally(raids.map(raid => raid.raidDisplayName)).map(
      ({ key, count }) => ({ name: key, count }),
    ),
    partners: tally(partners)
      .slice(0, TOP)
      .map(({ key, count }) => ({ discordId: key, count })),
    teammates: new Set(partners).size,
    newTeammates: new Set(awards.flatMap(a => a.newTeammateDiscordIds)).size,
  };
};

const summarizeSlayer = (
  assigned: readonly IWrappedSpin[],
  completed: readonly IWrappedSpin[],
  skipPurchases: number,
): IWrappedMember['slayer'] => {
  if (assigned.length + completed.length + skipPurchases === 0) {
    return undefined;
  }
  const completedIds = new Set(completed.map(spin => spin.id));
  const assignedIds = new Set(assigned.map(spin => spin.id));
  const touched = [
    ...assigned,
    ...completed.filter(spin => !assignedIds.has(spin.id)),
  ];
  return {
    assigned: assigned.length,
    completed: completed.length,
    rerolls: assigned.filter(spin => spin.spinType === 'REROLL').length,
    skipPurchases,
    bosses: [...groupBy(touched, spin => spin.task.bossMetric)]
      .map(([metric, spins]) => ({
        metric,
        name: spins[0].task.bossDisplayName,
        assigned: spins.filter(spin => assignedIds.has(spin.id)).length,
        completed: spins.filter(spin => completedIds.has(spin.id)).length,
      }))
      // The scene counts finished tasks, so the bosses are the ones finished most
      .sort(
        byDesc(
          boss => boss.completed,
          boss => boss.assigned,
        ),
      )
      .slice(0, TOP),
  };
};

// ---- The whole thing ----

const byFinish = (a: IWrappedFinish, b: IWrappedFinish) =>
  a.place - b.place || b.of - a.of;

// The bot's raid learner events ("Learner ToB") are competitions on Wise Old Man and count as
// events the clan ran, but nobody enters one to place in it
const isLearnerEvent = ({ title }: Pick<IWrappedCompetition, 'title'>) =>
  /^learner\b/i.test(title);

const MINIGAMES = [
  'last_man_standing',
  'soul_wars_zeal',
  'guardians_of_the_rift',
  'colosseum_glory',
];

// Bosses Wise Old Man tracks that the installed copy of its library (4.0.17) does not list:
// without this their kills are in no total. A newer copy knows both, and takes the paging
// out of the group gains call the insights page walks, so it is not a drop-in.
const NEWER_BOSSES = new Set<string>([TFA_METRIC, 'mad_angel']);
const isBoss = (metric: string) =>
  isKnownBoss(metric) || NEWER_BOSSES.has(metric);

const RAIDS = new Set<string>([...RAID_METRICS, TFA_METRIC]);

const summarizeGains = (
  gains: readonly IWrappedGain[],
): Pick<IWrappedMember, 'kills' | 'raidKills' | 'xp' | 'extras'> => {
  const totalsOf = (rows: readonly IWrappedGain[]) =>
    [...groupBy(rows, row => row.metric)]
      .map(([metric, group]) => ({
        metric,
        gained: sum(group.map(row => row.gained)),
      }))
      .sort(byDesc(row => row.gained));
  // "overall" is every skill added up; counting it beside them would double the total
  const trained = gains.filter(
    row => isSkill(row.metric) && row.metric !== 'overall',
  );
  const bosses = totalsOf(gains.filter(row => isBoss(row.metric)));
  const raids = bosses.filter(boss => RAIDS.has(boss.metric));
  const skills = totalsOf(trained);
  const gainedOn = (metric: string) =>
    sum(gains.filter(row => row.metric === metric).map(row => row.gained));
  const mains = gains.filter(row => row.main);
  const extras: IWrappedExtras = {
    clues: gainedOn('clue_scrolls_all'),
    levels: sum(
      trained
        .filter(row => row.main)
        .map(row => getLevel(row.end) - getLevel(row.start)),
    ),
    // Wise Old Man holds -1 for a boss the account is not on the hiscores for
    newBosses: mains.filter(row => isBoss(row.metric) && row.start < 0).length,
    ehb: Math.floor(gainedOn('ehb')),
    ehp: Math.floor(gainedOn('ehp')),
    minigames: MINIGAMES.map(metric => ({
      metric,
      gained: gainedOn(metric),
    })).filter(minigame => minigame.gained > 0),
  };
  const { minigames, ...counts } = extras;

  return {
    ...((minigames.length > 0 || sum(Object.values(counts)) > 0) && {
      extras,
    }),
    ...(bosses.length > 0 && {
      kills: {
        total: sum(bosses.map(boss => boss.gained)),
        bosses: bosses
          .slice(0, TOP)
          .map(({ metric, gained }) => ({ metric, kills: gained })),
      },
    }),
    ...(raids.length > 0 && {
      raidKills: {
        total: sum(raids.map(raid => raid.gained)),
        raids: raids.map(({ metric, gained }) => ({ metric, kills: gained })),
      },
    }),
    ...(skills.length > 0 && {
      xp: {
        total: sum(skills.map(skill => skill.gained)),
        skills: skills
          .slice(0, TOP)
          .map(({ metric, gained }) => ({ metric, xp: gained })),
      },
    }),
  };
};

const summarizeCollectionLog = (
  { slots, of, firstSync, items }: IWrappedCollectionLog,
  inWindow: (iso: string) => boolean,
): NonNullable<IWrappedMember['collectionLog']> => {
  const filled = (items ?? [])
    .filter(
      item => inWindow(item.at) && Date.parse(item.at) > Date.parse(firstSync),
    )
    .sort(byDesc(item => Date.parse(item.at)));
  return {
    slots,
    of,
    ...(items && { gained: filled.length }),
    ...(inWindow(firstSync) && { since: firstSync }),
    latest: filled.slice(0, TOP),
  };
};

type MemberFacts = Omit<IWrappedMember, 'ranks'>;

const RANKED_BY: Record<
  keyof IWrappedMember['ranks'],
  (member: MemberFacts) => number
> = {
  dropPoints: member => member.drops?.points ?? 0,
  gp: member => member.drops?.gp ?? 0,
  pets: member => member.pets?.count ?? 0,
  clanPoints: member => member.clanPoints?.earned ?? 0,
  raids: member => member.raids?.count ?? 0,
  slayerTasks: member => member.slayer?.completed ?? 0,
  kills: member => member.kills?.total ?? 0,
  raidKills: member => member.raidKills?.total ?? 0,
  xp: member => member.xp?.total ?? 0,
  competitions: member => member.entered?.count ?? 0,
  collectionLog: member => member.collectionLog?.slots ?? 0,
};

/**
 * A board holds only members with something on it, and equal values share a rank. A guest is
 * on none of them, and is told the place their number would take.
 */
const rankOn = (
  board: IWrappedLeader[],
  value: number,
  guest: boolean,
): IWrappedRank | undefined =>
  value > 0
    ? {
        rank: board.filter(row => row.value > value).length + 1,
        of: board.length + (guest ? 1 : 0),
        ...(guest && { guest }),
      }
    : undefined;

export const buildWrapped = (inputs: IWrappedInputs): IWrapped => {
  const { window, items } = inputs;
  // The bot's dates are ISO strings but not all of one spelling, so they are compared as instants
  const [opens, closes] = [Date.parse(window.from), Date.parse(window.to)];
  const inWindow = (iso: string) =>
    Date.parse(iso) >= opens && Date.parse(iso) < closes;
  const months = monthsIn(window);
  const onRoster = new Set(inputs.members.map(member => member.discordId));

  const audits = inputs.audits
    .filter(audit => inWindow(audit.createdAt))
    .map(audit => ({
      ...audit,
      // The bot's rows hold one boss under spellings a space or a capital apart
      bossName: audit.bossName
        ? gameCase(audit.bossName.replace(/\s+/g, ' ').trim())
        : null,
    }));
  const auditsOf = groupBy(audits, audit => audit.destinationDiscordId);
  // Drop points paid after the window closed, to wind today's balance back to its last day
  const laterDropPointsOf = groupBy(
    inputs.audits.filter(
      audit =>
        Date.parse(audit.createdAt) >= closes && !isClanPointAudit(audit),
    ),
    audit => audit.destinationDiscordId,
  );
  const gainsOf = groupBy(
    inputs.gains.filter(gain => gain.gained > 0),
    gain => gain.discordId,
  );
  // A member with more than one synced account is told about the fullest log
  const logOf = new Map(
    [...groupBy(inputs.collectionLogs, log => log.discordId)].map(
      ([discordId, logs]) => [
        discordId,
        [...logs].sort(byDesc(log => log.slots))[0],
      ],
    ),
  );
  const pluginUsers = new Set(inputs.pluginUsers);
  const roleChangesOf = groupBy(
    inputs.roleChanges.filter(change => inWindow(change.at)),
    change => change.discordId,
  );
  const allRoleChangesOf = groupBy(
    inputs.roleChanges,
    change => change.discordId,
  );
  const roleOf = new Map(inputs.roles.map(held => [held.discordId, held.role]));
  const isOurs = (team: Pick<IWrappedTeamEvent['teams'][number], 'members'>) =>
    team.members.some(id => onRoster.has(id));
  // A bingo run for another server is no event of the clan's
  const teamEvents = inputs.teamEvents
    .filter(event => inWindow(event.endsAt) && event.teams.some(isOurs))
    .sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt));
  const competitions = inputs.competitions.filter(competition =>
    inWindow(competition.endsAt),
  );
  // The bot's own places stand for a competition it paid for: a raid of the week is two
  // competitions on Wise Old Man, one a mode, under the one title the bot pays on
  // (every audit: one that ended on the window's last day is paid just after it)
  const paidTitles = inputs.audits.flatMap(
    ({ type, competitionTitle, createdAt }) =>
      type === 'COMPETITION' && competitionTitle
        ? [{ title: itemKey(competitionTitle), at: Date.parse(createdAt) }]
        : [],
  );
  const isPaid = ({ title, endsAt }: IWrappedCompetition) => {
    const key = itemKey(title);
    const ended = Date.parse(endsAt);
    return paidTitles.some(
      paid =>
        key.startsWith(paid.title) && Math.abs(paid.at - ended) < WIN_PAID_MS,
    );
  };
  const unpaid = new Set(
    competitions
      .filter(competition => !isPaid(competition))
      .map(({ id }) => id),
  );
  const raids = inputs.raids.filter(raid => inWindow(raid.approvedAt));
  const assigned = inputs.spins.filter(spin => inWindow(spin.spunAt));
  const completed = inputs.spins.filter(
    spin => spin.completion && inWindow(spin.completion.completedAt),
  );
  const pbsSet = inputs.personalBests.filter(pb => inWindow(pb.createdAt));
  // The boards as the window closed: a best beaten since still stood then
  const pbBoards = heldByCurrentMembers(
    inputs.personalBests.filter(pb => Date.parse(pb.createdAt) < closes),
    id => onRoster.has(id),
  );
  const claims = inputs.bounties
    .flatMap(bounty =>
      bounty.claims.map((claim, index) => ({
        discordId: claim.discordId,
        boss: bounty.task.bossDisplayName,
        placement: index + 1,
        itemName: claim.itemName,
        clanPoints: claim.rewardClanPoints,
        at: claim.claimedAt,
      })),
    )
    .filter(claim => inWindow(claim.at));

  const factsFor = ({
    discordId,
    points,
    joined,
  }: IWrappedInputs['members'][number]): MemberFacts => {
    const own = auditsOf.get(discordId) ?? [];
    const ofType = (type: string) => own.filter(audit => audit.type === type);
    const drops = ofType('AUTOMATED');
    const gains = gainsOf.get(discordId) ?? [];
    const accounts = [
      ...new Set(
        [...gains.filter(row => row.main), ...gains].map(row => row.account),
      ),
    ];
    const pointsEnd =
      points -
      sum((laterDropPointsOf.get(discordId) ?? []).map(a => a.pointsGiven));
    // Points taken away by hand leave no audit, so the sum can pass the balance
    const pointsStart = Math.max(
      0,
      pointsEnd -
        sum(own.filter(a => !isClanPointAudit(a)).map(a => a.pointsGiven)),
    );
    const set = pbsSet.filter(pb =>
      pb.participantDiscordIds.includes(discordId),
    ).length;
    const placements = ofType('COMPETITION').flatMap(audit =>
      !audit.competitionTitle
        ? []
        : [
            {
              title: audit.competitionTitle,
              placement: audit.placement,
              points: audit.pointsGiven,
              at: audit.createdAt,
            },
          ],
    );
    const bounties = claims
      .filter(claim => claim.discordId === discordId)
      .map(({ boss, placement, itemName, clanPoints, at }) => ({
        boss,
        placement,
        itemName,
        clanPoints,
        at,
      }));
    const log = logOf.get(discordId);
    const finishOf = ({
      title,
      metric,
      endsAt,
      entrants,
    }: IWrappedCompetition): IWrappedFinish => ({
      title,
      metric,
      // A member with two accounts in it is told about the better one
      place: entrants.indexOf(discordId) + 1,
      of: entrants.length,
      endsAt,
    });
    const finishes = competitions.filter(competition =>
      competition.entrants.includes(discordId),
    );
    const ranked = finishes.filter(finish => !isLearnerEvent(finish));
    const played = teamEvents.flatMap(({ teams, ...event }) => {
      const team = teams.find(({ members }) => members.includes(discordId));
      return team
        ? [
            {
              ...event,
              team: team.name,
              place: team.place,
              of: teams.length,
              drops: team.drops.filter(id => id === discordId).length,
              teamDrops: team.drops.length,
            },
          ]
        : [];
    });
    const [best] = ranked.map(finishOf).sort(byFinish);
    const podium = ranked
      .filter(({ id }) => unpaid.has(id))
      .map(finishOf)
      .filter(({ place }) => place <= PODIUM_PLACES)
      .sort(byFinish);
    const clanFirsts = ofType('CLAN_FIRST').map(audit => ({
      title: audit.competitionTitle ?? '',
      placement: audit.placement,
      at: audit.createdAt,
    }));

    return {
      discordId,
      joined,
      capeRank: {
        start: capeRankForPoints(pointsStart),
        end: capeRankForPoints(pointsEnd),
        pointsStart,
        pointsEnd,
      },
      heldRank: heldRank(
        roleOf.get(discordId),
        allRoleChangesOf.get(discordId) ?? [],
      ),
      ...(accounts.length > 1 && { accounts }),
      usesPlugin: pluginUsers.has(discordId),
      grandmasterSince: grandmasterSince(roleChangesOf.get(discordId) ?? []),
      drops: summarizeDrops(drops, items, months),
      pets: summarizePets(drops, inputs.pets),
      clanPoints: summarizeClanPoints(own.filter(isClanPointAudit)),
      raids: summarizeRaids(
        discordId,
        raids.filter(raid => raid.participantDiscordIds.includes(discordId)),
      ),
      slayer: summarizeSlayer(
        assigned.filter(spin => spin.discordId === discordId),
        completed.filter(spin => spin.discordId === discordId),
        ofType('BOSS_WHEEL_SKIP_PURCHASE').length,
      ),
      ...(set > 0 && {
        personalBests: {
          set,
          bests: buildUserCategoryBests(discordId, pbBoards)
            .filter(({ best }) => inWindow(best.createdAt))
            .map(({ best, rank, totalEntries }) => ({
              categoryKey: best.categoryKey,
              bossName: best.bossName,
              scale: best.scale,
              raidLevel: best.raidLevel,
              timeDisplay: best.timeDisplay,
              rank,
              of: totalEntries,
              at: best.createdAt,
            }))
            .sort((a, b) => a.rank - b.rank),
        },
      }),
      ...(bounties.length > 0 && { bounties }),
      ...(placements.length > 0 && { competitions: { placements } }),
      ...(clanFirsts.length > 0 && { clanFirsts }),
      ...(played.length > 0 && { teamEvents: played }),
      ...(finishes.length > 0 && {
        entered: {
          count: finishes.length,
          ...(best && { best }),
          ...(podium.length > 0 && { podium }),
        },
      }),
      ...summarizeGains(gains),
      ...(log && { collectionLog: summarizeCollectionLog(log, inWindow) }),
    };
  };

  const facts = inputs.members.map(factsFor);
  const petOwners = facts.flatMap(member => member.pets ?? []);
  const logs = facts.flatMap(member => member.collectionLog ?? []);
  const clanDrops = audits.filter(audit => audit.type === 'AUTOMATED');
  const drops = summarizeDrops(clanDrops, items, months);
  const biggestId = drops?.biggest?.itemId;
  const rankKeys = Object.keys(RANKED_BY) as (keyof typeof RANKED_BY)[];
  // A guest's year is their own: it takes no place among the clan's
  const guests = new Set(inputs.guests);
  const offBoards = new Set([...EVENTS_EXCLUDED_DISCORD_IDS, ...guests]);
  const boards = Object.fromEntries(
    rankKeys.map(key => [
      key,
      facts
        .filter(member => !offBoards.has(member.discordId))
        .map(member => ({
          discordId: member.discordId,
          value: RANKED_BY[key](member),
        }))
        .filter(row => row.value > 0)
        .sort(byDesc(row => row.value)),
    ]),
  ) as Record<keyof typeof RANKED_BY, IWrappedLeader[]>;

  return {
    clan: {
      members: inputs.members.length,
      drops,
      ...(biggestId !== undefined && {
        biggestTo: tally(
          clanDrops
            .filter(drop => itemOf(drop, items)?.id === biggestId)
            .map(drop => drop.destinationDiscordId),
        ).map(({ key, count }) => ({ discordId: key, count })),
      }),
      ...(petOwners.length > 0 && {
        pets: {
          count: sum(petOwners.map(pets => pets.count)),
          members: petOwners.length,
        },
      }),
      clanPoints: sum(facts.map(member => member.clanPoints?.earned ?? 0)),
      ...summarizeGains([...gainsOf.values()].flat()),
      teamEvents: teamEvents.map(({ teams, ...event }) => ({
        ...event,
        teams: teams.length,
        // In a bingo between clans, the other clans' drops are not the clan's
        drops: sum(teams.filter(isOurs).map(team => team.drops.length)),
        winner: teams.find(team => team.place === 1)?.name,
      })),
      competitions: competitions.length,
      raids: raids.length,
      slayerTasks: completed.length,
      personalBests: pbsSet.length,
      bounties: claims.length,
      pluginUsers: facts.filter(member => member.usesPlugin).length,
      ...(logs.length > 0 && {
        collectionLog: {
          members: logs.length,
          of: Math.max(...logs.map(log => log.of)),
        },
      }),
      grandmasters: facts
        .flatMap(({ discordId, grandmasterSince: at }) =>
          at ? [{ discordId, at }] : [],
        )
        .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
        .map(({ discordId }) => discordId),
      leaders: Object.fromEntries(
        rankKeys.map(key => [key, boards[key].slice(0, LEADERS)]),
      ) as IWrappedClan['leaders'],
    },
    members: facts.map(member => ({
      ...member,
      ranks: Object.fromEntries(
        rankKeys.flatMap(key => {
          const rank =
            !EVENTS_EXCLUDED_DISCORD_IDS.has(member.discordId) &&
            rankOn(
              boards[key],
              RANKED_BY[key](member),
              guests.has(member.discordId),
            );
          return rank ? [[key, rank]] : [];
        }),
      ),
    })),
  };
};
