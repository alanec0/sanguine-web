import type { IPersonalBest } from '~/data/personal-bests';
import { formatAccountWithMain } from '~/utils/account-matching';

// OSRS kill times are tick-aligned (0.6s ticks), so a real time's decimal is always .0/.2/.4/.6/.8.
// With the in-game "precise timing" setting off, the game rounds the displayed time to the nearest
// second, so a submitted "0:55" could truly be anything from 54.6 to 55.4. To keep imprecise
// submissions from outranking precise ones, they rank at the worst (slowest) candidate: +0.4s.
// Mirrors IMPRECISE_PB_PENALTY_SECONDS in the Discord bot (osrs-discord-clan-manager).
export const IMPRECISE_PB_PENALTY_SECONDS = 0.4;

// Bosses whose PB is a depth rather than a time. Doom of Mokhaiotl runs are measured by the deepest
// delve reached (higher is better), so these categories rank descending and never carry the
// imprecise-timing penalty. The bot stores the level in the same timeDisplay/timeSeconds fields
// ("Delve 12" / 12), so `isDelveBoss` is the switch everywhere the two metrics differ. Mirrors
// DELVE_BOSSES in the Discord bot (osrs-discord-clan-manager).
export const DELVE_BOSSES: readonly string[] = ['Doom of Mokhaiotl'];

export const isDelveBoss = (bossName: string | undefined): boolean =>
  bossName != null && DELVE_BOSSES.includes(bossName);

const DELVE_DISPLAY_PATTERN = /^delve \d+$/i;

// Doom was briefly tracked by kill time before the bot switched it to deepest delve. Those time
// rows can't be compared against a delve level, so they're treated as defunct and never shown.
export const isDefunctPersonalBest = (
  pb: Pick<IPersonalBest, 'bossName' | 'timeDisplay'>,
): boolean =>
  isDelveBoss(pb.bossName) && !DELVE_DISPLAY_PATTERN.test(pb.timeDisplay);

// Whether a record counts as precise. A delve level is exact by definition; a time is precise
// only when it was submitted with a decimal. Shared with the data layer for legacy rows that
// predate the stored flag.
export const derivePbPrecision = (
  pb: Pick<IPersonalBest, 'bossName' | 'timeDisplay'> & {
    isPreciseTime?: boolean | null;
  },
): boolean =>
  isDelveBoss(pb.bossName) ||
  (pb.isPreciseTime ?? pb.timeDisplay.includes('.'));

// The fields ranking needs — kept narrow so tests and partial rows can use the comparator too.
type PbTimeLike = Pick<
  IPersonalBest,
  'bossName' | 'isPreciseTime' | 'effectiveTimeSeconds'
>;

// Ranking order within one category. Times: effective (worst-case) time ascending; at an exact
// tie the precise time wins, since the imprecise one is only *assumed* to be that fast. Delves:
// deepest first. Only meaningful between records of the same boss.
export const comparePbTimes = (a: PbTimeLike, b: PbTimeLike): number =>
  isDelveBoss(a.bossName)
    ? b.effectiveTimeSeconds - a.effectiveTimeSeconds
    : a.effectiveTimeSeconds - b.effectiveTimeSeconds ||
      Number(b.isPreciseTime) - Number(a.isPreciseTime);

export interface IResolvedParticipant {
  discordId: string;
  // "AltName (MainName)" when the player ran on a registered alt, the main nickname otherwise, or
  // "Unknown" if they're no longer a tracked member.
  displayName: string;
  // Whether we know who this is (drives whether the name links to a profile).
  isMember: boolean;
}

// Resolves a PB roster to display names, reusing the shared "AltName (MainName)" convention from
// drops. The alt is taken straight from the stored participantAltNames (the bot validates it at
// submission), so no name-matching is needed here — only formatting.
export const resolvePbParticipants = (
  participantDiscordIds: string[],
  participantAltNames: string[],
  nameByDiscordId: Record<string, string>,
): IResolvedParticipant[] =>
  participantDiscordIds.map((discordId, index) => {
    const mainName = nameByDiscordId[discordId];
    const altName = participantAltNames[index] ?? '';
    if (!mainName) {
      return {
        discordId,
        displayName: altName || 'Unknown',
        isMember: false,
      };
    }
    return {
      discordId,
      displayName: altName
        ? formatAccountWithMain(altName, mainName)
        : mainName,
      isMember: true,
    };
  });

// The records that still belong on a board: those whose every participant is still in the clan.
// A record leaves the boards as soon as anyone who set it leaves, a team's included, so a board
// only ever names current members.
export const heldByCurrentMembers = (
  personalBests: IPersonalBest[],
  isCurrentMember: (discordId: string) => boolean,
): IPersonalBest[] =>
  personalBests.filter(pb => pb.participantDiscordIds.every(isCurrentMember));

// The game writes a time under ten minutes with one minute digit ("0:58"), but submissions are
// typed by hand and some arrive padded ("00:58"). Shown unpadded so a column of times lines up.
export const formatPbTimeDisplay = (timeDisplay: string): string =>
  timeDisplay.replace(/^0(\d:)/, '$1');

const CLOCK = /^(\d+):(\d{2})(?:\.(\d+))?$/;

/**
 * A result as a stopwatch running up to it showed it, `share` of the way there (0 to 1): the
 * same fields, counting. A delve's depth counts up the same way.
 */
export const pbOnTheWay = (display: string, share: number): string => {
  if (share >= 1) return display;
  const clock = CLOCK.exec(display);
  if (!clock) {
    return display.replace(/\d+$/, depth => String(Math.floor(+depth * share)));
  }
  const [, minutes, seconds, fraction = ''] = clock;
  const unit = 10 ** fraction.length;
  const now = Math.floor(
    ((+minutes * 60 + +seconds) * unit + +fraction) * share,
  );
  const whole = Math.floor(now / unit);
  const shown = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  return fraction
    ? `${shown}.${String(now % unit).padStart(fraction.length, '0')}`
    : shown;
};

// A (boss, scale, invocation) bucket with each team's best result, best first.
export interface ICategoryLeaderboard {
  categoryKey: string;
  bossName: string;
  scale: number;
  raidLevel?: number;
  entries: IPersonalBest[];
}

// One of a member's category bests, with where that time ranks against the whole clan.
export interface IUserCategoryBest {
  categoryKey: string;
  bossName: string;
  scale: number;
  raidLevel?: number;
  best: IPersonalBest;
  // Rank and total are measured against unique teams (each team's fastest time), matching the
  // leaderboard — so "#2 of 4" means 2nd-fastest team out of 4 teams that have logged this
  // category, not 2nd of every individual submission.
  rank: number;
  totalEntries: number;
  // The registered alt this member ran their best on, or '' if it was their main.
  userAltName: string;
}

// Team-size word, e.g. "Solo", "Trio", "8-man". Invocation is appended for ToA-style content.
export const formatScaleLabel = (scale: number, raidLevel?: number): string => {
  const word =
    scale === 1
      ? 'Solo'
      : scale === 2
        ? 'Duo'
        : scale === 3
          ? 'Trio'
          : `${scale}-man`;
  return raidLevel != null ? `${word} (${raidLevel} Invo)` : word;
};

// Full self-contained label. Solo bosses with no invocation read as just the boss name.
export const formatCategoryLabel = (
  bossName: string,
  scale: number,
  raidLevel?: number,
): string =>
  scale === 1 && raidLevel == null
    ? bossName
    : `${bossName}, ${formatScaleLabel(scale, raidLevel)}`;

const sortCategories = (
  a: Pick<ICategoryLeaderboard, 'bossName' | 'scale' | 'raidLevel'>,
  b: Pick<ICategoryLeaderboard, 'bossName' | 'scale' | 'raidLevel'>,
) =>
  a.bossName.localeCompare(b.bossName) ||
  (a.raidLevel ?? 0) - (b.raidLevel ?? 0) ||
  a.scale - b.scale;

// Groups records by category and ranks each group best first. This is the only place records are
// put in order, and it is always one category at a time: comparePbTimes means nothing between
// bosses (a time is better smaller, a delve better bigger), so sorting a mixed list with it gives
// an order that contradicts itself and scrambles every board. On an exact tie the record set
// first ranks higher, so the order never depends on how the database returned the rows.
const rankByCategory = (
  personalBests: IPersonalBest[],
): Map<string, IPersonalBest[]> => {
  const byCategory = personalBests.reduce((map, pb) => {
    map.set(pb.categoryKey, [...(map.get(pb.categoryKey) ?? []), pb]);
    return map;
  }, new Map<string, IPersonalBest[]>());

  return new Map(
    [...byCategory].map(([categoryKey, categoryPbs]) => [
      categoryKey,
      [...categoryPbs].sort(
        (a, b) =>
          comparePbTimes(a, b) ||
          (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0),
      ),
    ]),
  );
};

// Order-independent identity of the team that set a PB: the sorted set of participant Discord IDs.
// Alt labels are intentionally ignored — credit always flows to the Discord owner, so a player on
// their main and that same player on an alt are the same competitor.
const participantSetKey = (pb: IPersonalBest): string =>
  [...new Set(pb.participantDiscordIds)].sort().join(',');

// Collapses one category's best-first list (see rankByCategory) to each distinct team's best
// result: a team's first appearance is its best, and order is preserved. A team that holds several
// fast times therefore occupies a single slot, so more of the clan lands on the board rather than
// one team taking every spot. This is the shared "one entry per unique team" rule behind both the
// leaderboard and a member's clan-wide rank.
const fastestPerTeam = (rankedCategoryPbs: IPersonalBest[]): IPersonalBest[] =>
  rankedCategoryPbs.filter(
    (pb, index) =>
      rankedCategoryPbs.findIndex(
        other => participantSetKey(other) === participantSetKey(pb),
      ) === index,
  );

// Every category's team field: each distinct team's best result, best first.
const teamFieldsByCategory = (
  personalBests: IPersonalBest[],
): Map<string, IPersonalBest[]> =>
  new Map(
    [...rankByCategory(personalBests)].map(([categoryKey, ranked]) => [
      categoryKey,
      fastestPerTeam(ranked),
    ]),
  );

// Builds the category leaderboards from raw PBs in any order: each distinct team's best result,
// best first, up to `limit` per category (every team when no limit is given). Categories come back
// alphabetical by boss, then by invocation and team size.
export const buildCategoryLeaderboards = (
  personalBests: IPersonalBest[],
  limit = Infinity,
): ICategoryLeaderboard[] =>
  [...teamFieldsByCategory(personalBests).values()]
    .map(teamField => {
      const [first] = teamField;
      return {
        categoryKey: first.categoryKey,
        bossName: first.bossName,
        scale: first.scale,
        raidLevel: first.raidLevel,
        entries: teamField.slice(0, limit),
      };
    })
    .sort(sortCategories);

// The distinct discordIds appearing across a set of PBs — the set of names that need resolving.
export const collectParticipantDiscordIds = (
  personalBests: IPersonalBest[],
): string[] => [
  ...new Set(personalBests.flatMap(pb => pb.participantDiscordIds)),
];

// A member's best result in each category they've appeared in, with its clan-wide rank measured
// against unique teams: the same position the leaderboard shows it at. `allInCategories` must
// contain every submission for those categories (in any order) so the full field of teams is known.
export const buildUserCategoryBests = (
  discordId: string,
  allInCategories: IPersonalBest[],
): IUserCategoryBest[] =>
  [...teamFieldsByCategory(allInCategories).values()]
    .flatMap(teamField => {
      // The field is best first, so the first entry with the member in it is their best, and
      // where it sits is their rank.
      const index = teamField.findIndex(pb =>
        pb.participantDiscordIds.includes(discordId),
      );
      if (index < 0) {
        return [];
      }
      const best = teamField[index];
      return [
        {
          categoryKey: best.categoryKey,
          bossName: best.bossName,
          scale: best.scale,
          raidLevel: best.raidLevel,
          best,
          rank: index + 1,
          totalEntries: teamField.length,
          userAltName:
            best.participantAltNames[
              best.participantDiscordIds.indexOf(discordId)
            ] ?? '',
        },
      ];
    })
    .sort(sortCategories);

// What a search can find a board by: the boss, its initials the way players say them ("tob",
// "cox", "cg": a leading "The" is not part of them) and its team size.
const boardSearchText = (board: ICategoryLeaderboard): string => {
  const words = board.bossName
    .toLowerCase()
    .split(/[^a-z0-9']+/)
    .filter(Boolean);
  const initials = words
    .slice(words[0] === 'the' ? 1 : 0)
    .map(word => word[0])
    .join('');
  return `${board.bossName} ${initials} ${formatScaleLabel(
    board.scale,
    board.raidLevel,
  )}`.toLowerCase();
};

// A member name is only searched for from two letters up: one letter is in nearly every name.
const MEMBER_SEARCH_MIN_LENGTH = 2;

export interface IPbBoardSearchResult {
  board: ICategoryLeaderboard;
  // Ids of the board's entries set by a member the search named, in board order. Empty when the
  // board was found by its boss alone.
  memberHitIds: string[];
}

// Narrows the boards to those a search names: by boss (every word of the search must be in the
// boss name, its initials or its team size), or by a member on the board (the whole search inside
// their name, or the name of the alt they ran on). An empty search keeps every board.
export const searchPbBoards = (
  boards: ICategoryLeaderboard[],
  query: string,
  nameByDiscordId: Record<string, string>,
): IPbBoardSearchResult[] => {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return boards.map(board => ({ board, memberHitIds: [] }));
  }
  const words = needle.split(/\s+/);
  const namesMember = (entry: IPersonalBest) =>
    entry.participantDiscordIds.some((discordId, index) => {
      const mainName = nameByDiscordId[discordId];
      return (
        mainName != null &&
        [mainName, entry.participantAltNames[index] ?? ''].some(name =>
          name.toLowerCase().includes(needle),
        )
      );
    });

  return boards.flatMap(board => {
    const memberHitIds =
      needle.length >= MEMBER_SEARCH_MIN_LENGTH
        ? board.entries.filter(namesMember).map(entry => entry.id)
        : [];
    const text = boardSearchText(board);
    const namesBoss = words.every(word => text.includes(word));
    return namesBoss || memberHitIds.length > 0
      ? [{ board, memberHitIds }]
      : [];
  });
};
