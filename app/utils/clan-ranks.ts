// Some in-game winner ranks are reported by Wise Old Man under a generic role
// name that doesn't match our icon filenames, so they need an explicit mapping.
const RANK_IMAGE_OVERRIDES: Record<string, string> = {
  leader: 'botw_winner_rank',
  blood: 'rotw_winner_rank',
  skiller: 'sotw_winner_rank',
};

export const fetchRankImage = (rankName: string) => {
  const rank = rankName.toLocaleLowerCase();
  return `/rank-icons/${RANK_IMAGE_OVERRIDES[rank] ?? rank}.png`;
};

// WOM reports the monthly winner ranks under generic role names (see
// RANK_IMAGE_OVERRIDES); spell out what they actually mean wherever a rank is
// shown as text. The wrath rank is Sanguine's grandmaster tier, and the quester rank
// is the event team's.
const RANK_LABEL_OVERRIDES: Record<string, string> = {
  blood: 'RotW winner',
  leader: 'BotW winner',
  quester: 'event team',
  skiller: 'SotW winner',
  wrath: 'grandmaster',
};

export const rankLabel = (rank: string) =>
  RANK_LABEL_OVERRIDES[rank.toLocaleLowerCase()] ?? rank.replace(/_/g, ' ');

// The cape ranks and the drop points each starts at, lowest first. Mirrors PointsRoles in the
// Discord bot (services/constants/roles.ts): keep the two in sync.
const CAPE_RANKS: readonly (readonly [rank: string, minPoints: number])[] = [
  ['natural', 0],
  ['sage', 50],
  ['destroyer', 100],
  ['legend', 200],
  ['myth', 300],
  ['tztok', 500],
  ['tzkal', 700],
  ['beast', 1000],
  ['hellcat', 2000],
];

export const isCapeRank = (rank: string | null) =>
  CAPE_RANKS.some(([name]) => name === rank);

/** A rank held for a week, by that week's winner. */
export const isWinnerRank = (rank: string) =>
  Object.hasOwn(RANK_IMAGE_OVERRIDES, rank);

/** A rank that is given and kept, not earned by points or won for a week: staff, Grandmaster. */
export const isGivenRank = (rank: string) =>
  RANK_ORDER.includes(rank) &&
  !isCapeRank(rank) &&
  !isWinnerRank(rank) &&
  rank !== 'guest';

const capeLinesCrossed = (from: number, to: number) =>
  CAPE_RANKS.filter(([, min]) => min > from && min <= to);

/** The cape ranks a member climbing from one count of points to another passed into, lowest first. */
export const capeRanksReached = (from: number, to: number): string[] =>
  capeLinesCrossed(from, to).map(([rank]) => rank);

/**
 * The points a climb from one count to another has reached, `share` of the way through (0 to
 * 1). Every rank passed is given the same time, however many points wide it is: counted
 * evenly, the low ranks would go by unseen.
 */
export const capeClimbPoints = (
  from: number,
  to: number,
  share: number,
): number => {
  const marks = [
    ...new Set([from, ...capeLinesCrossed(from, to).map(([, min]) => min), to]),
  ];
  if (share >= 1 || marks.length < 2) return to;
  const at = Math.max(0, share) * (marks.length - 1);
  const leg = Math.floor(at);
  return Math.round(marks[leg] + (marks[leg + 1] - marks[leg]) * (at - leg));
};

export const capeRankForPoints = (points: number): string =>
  CAPE_RANKS.filter(([, minPoints]) => points >= minPoints).at(-1)?.[0] ??
  CAPE_RANKS[0][0];

// Sanguine clan rank hierarchy, highest to lowest. WOM reports the winner ranks
// under generic role names (see RANK_IMAGE_OVERRIDES): blood = rotw, leader =
// botw, skiller = sotw.
const RANK_ORDER = [
  'owner',
  'deputy_owner',
  'administrator',
  'moderator',
  'blood',
  'leader',
  'skiller',
  'quester',
  'wrath',
  'hellcat',
  'beast',
  'tzkal',
  'tztok',
  'myth',
  'legend',
  'destroyer',
  'sage',
  'natural',
  'guest',
];

// Lower index = higher rank. Unknown ranks sort to the bottom.
export const getRankSortIndex = (rankName: string) => {
  const index = RANK_ORDER.indexOf(rankName.toLocaleLowerCase());
  return index === -1 ? RANK_ORDER.length : index;
};
