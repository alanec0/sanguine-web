// Read-side helpers for the public bingo page: turning a team's per-tile
// standing into what its board shows.

import type {
  BingoLineKind,
  IBingoEvent,
  IBingoLine,
  IBingoTeamLine,
} from '~/services/bingo-service.server';

/**
 * A bingo's event as a page may show it. Loaders read the admin payload, whose
 * event also says which Discord server it runs in and who approves: field-picked
 * so none of that reaches a browser.
 */
export const publicBingoEvent = ({
  id,
  slug,
  name,
  status,
  startDate,
  endDate,
  fixedEnd,
  plannedStart,
  autoStart,
  autoEnd,
  timeUp,
  rules,
  links,
  womCompetitionId,
}: IBingoEvent): IBingoEvent => ({
  id,
  slug,
  name,
  status,
  startDate,
  endDate,
  fixedEnd,
  plannedStart,
  autoStart,
  autoEnd,
  timeUp,
  rules,
  links,
  womCompetitionId,
});

/** A bingo that has not ended: a draft, or one that is running. */
export const isOpenBingo = ({ status }: { status: string }): boolean =>
  status === 'DRAFT' || status === 'ACTIVE';

/** The team a signed-in visitor plays for, or null: they are on no roster here. */
export const viewerTeam = <T extends { memberDiscordIds: string[] }>(
  standings: T[],
  discordId: string,
): T | null =>
  standings.find(standing => standing.memberDiscordIds.includes(discordId)) ??
  null;

/** One of the visitor's own drops, as their list shows it: nobody's id in it */
export interface IViewerDrop {
  tileIndex: number;
  item: string | null;
  note: string | null;
  submittedAt: string;
  status: 'WAITING' | 'APPROVED' | 'REJECTED';
  reason: string | null;
}

/** The drops one player sent in, out of everything their team did; newest first. */
export const viewerDrops = (
  submissions: (IViewerDrop & { submittedByDiscordId: string })[],
  discordId: string,
): IViewerDrop[] =>
  submissions
    .filter(submission => submission.submittedByDiscordId === discordId)
    .map(({ tileIndex, item, note, submittedAt, status, reason }) => ({
      tileIndex,
      item,
      note,
      submittedAt,
      status,
      reason,
    }))
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

/** Screenshot types the events API takes, and the most it takes of one. */
export const SCREENSHOT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
];
export const MAX_SCREENSHOT_BYTES = 10 * 1024 * 1024;

/** What is wrong with a screenshot picked for a drop, or null when it will do. */
export const screenshotProblem = (file: {
  size: number;
  type: string;
}): string | null => {
  if (file.size === 0) {
    return 'Attach a screenshot.';
  }
  if (!SCREENSHOT_TYPES.includes(file.type)) {
    return 'The screenshot must be a PNG, JPEG, WebP or GIF.';
  }
  return file.size > MAX_SCREENSHOT_BYTES
    ? 'Screenshots can be 10 MB at most.'
    : null;
};

/** How far along a team is on one tile, as the board colours it. */
export type BingoTileState = 'untouched' | 'pending' | 'progress' | 'complete';

export const bingoTileState = (tile: {
  progress: number;
  complete: boolean;
  pendingSubmissions: number;
}): BingoTileState => {
  if (tile.complete) {
    return 'complete';
  }
  if (tile.progress > 0) {
    return 'progress';
  }
  return tile.pendingSubmissions > 0 ? 'pending' : 'untouched';
};

/**
 * A tile whose waiting drops would finish it if approved. The events service
 * takes no more on it until staff approve or reject one.
 */
export const bingoTileQueueFull = (
  tile: { progress: number; pendingSubmissions: number },
  quantity: number,
): boolean =>
  tile.pendingSubmissions > 0 &&
  tile.progress + tile.pendingSubmissions >= quantity;

export const bingoLineLabel = (line: {
  kind: BingoLineKind;
  index: number;
}): string => {
  switch (line.kind) {
    case 'ROW':
      return `Row ${line.index + 1}`;
    case 'COLUMN':
      return `Column ${line.index + 1}`;
    case 'DIAGONAL':
      return line.index === 0 ? 'Diagonal ↘' : 'Diagonal ↙';
  }
};

/**
 * Grid indexes that sit on a line the team has a bingo on, each mapped to the
 * highest tier of any such line through it — what the board rings in gold.
 */
export const bingoTierByTile = (
  lines: IBingoLine[],
  teamLines: IBingoTeamLine[],
): Map<number, number> =>
  teamLines.reduce((tierByTile, teamLine) => {
    const line = lines.find(
      candidate =>
        candidate.kind === teamLine.kind && candidate.index === teamLine.index,
    );
    return (line?.tileIndexes ?? []).reduce(
      (acc, tileIndex) =>
        acc.set(tileIndex, Math.max(acc.get(tileIndex) ?? 0, teamLine.tier)),
      tierByTile,
    );
  }, new Map<number, number>());

/**
 * The mark a tile on a bingo line carries: one star per tier of the bingo, so a
 * tier 2 line reads differently from a tier 1 one at a glance. Past three the
 * stars would crowd the tile, so it becomes a count.
 */
export const bingoStars = (tier: number): string =>
  tier <= 3 ? '★'.repeat(Math.max(1, tier)) : `★×${tier}`;

/** A team accent (#RRGGBB) at an opacity, as #RRGGBBAA. */
export const withAlpha = (hex: string, alpha: number): string =>
  `${hex}${Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, '0')}`;

/**
 * How full each tier's segment of a tile's bar is (0 to 1), in tier order: 1 for
 * a tier already reached, a fraction for the one being worked on, 0 beyond it.
 * The board shows tiers this way rather than by shade, which three steps of one
 * colour could not make readable.
 */
export const bingoTierFills = (
  tiers: { quantity: number }[],
  progress: number,
): number[] =>
  tiers.map((tier, index) => {
    const from = tiers[index - 1]?.quantity ?? 0;
    const span = tier.quantity - from;
    if (span <= 0) {
      return progress >= tier.quantity ? 1 : 0;
    }
    return Math.min(1, Math.max(0, (progress - from) / span));
  });

/** Every team's drops in one list, newest approval first. */
export const latestBingoDrops = <
  TTeam extends { drops: { approvedAt: string }[] },
>(
  teams: TTeam[],
  limit: number,
): { team: TTeam; drop: TTeam['drops'][number] }[] =>
  teams
    .flatMap(team => team.drops.map(drop => ({ team, drop })))
    .sort((a, b) => b.drop.approvedAt.localeCompare(a.drop.approvedAt))
    .slice(0, limit);

/**
 * The drops in `after` that `before` did not have, newest first: what a refresh
 * of the page brought in. A drop is told apart by its team, when it was approved
 * and what it was, never by its tile's place, which a board edit can move.
 */
export const newBingoDrops = <
  TTeam extends {
    teamId: string;
    drops: { approvedAt: string; item: string | null }[];
  },
>(
  before: TTeam[],
  after: TTeam[],
): { team: TTeam; drop: TTeam['drops'][number] }[] => {
  const dropKey = ({
    team,
    drop,
  }: {
    team: TTeam;
    drop: TTeam['drops'][number];
  }) => [team.teamId, drop.approvedAt, drop.item].join('|');
  const known = new Set(latestBingoDrops(before, Infinity).map(dropKey));
  return latestBingoDrops(after, Infinity).filter(
    entry => !known.has(dropKey(entry)),
  );
};

/**
 * Who is in front, for the page header: "Reapers leads with 42 pts", or the
 * tie when the top teams are level. Null before anyone has scored.
 */
export const bingoLeaderLine = (
  teams: { name: string; rank: number; points: number }[],
  { over }: { over: boolean },
): string | null => {
  const leaders = teams.filter(team => team.rank === 1 && team.points > 0);
  if (leaders.length === 0) {
    return null;
  }
  const points = `${leaders[0].points} pt${leaders[0].points === 1 ? '' : 's'}`;
  if (leaders.length === 1) {
    return `${leaders[0].name} ${over ? 'won' : 'leads'} with ${points}`;
  }
  const who =
    leaders.length <= 3
      ? leaders.map(team => team.name).join(', ')
      : `${leaders.length} teams`;
  return `${who} tied ${over ? 'for 1st' : 'for the lead'} on ${points}`;
};

/**
 * How long until a bingo starts, for the pre-start notice: "in 2 days 3 hours",
 * "in 5 hours 12 minutes", "in 12 minutes". The two largest units only, and
 * null once the moment has arrived.
 */
export const startsInLabel = (msUntilStart: number): string | null => {
  const totalMinutes = Math.ceil(msUntilStart / 60_000);
  if (totalMinutes <= 0) {
    return null;
  }
  const unit = (n: number, name: string) => `${n} ${name}${n === 1 ? '' : 's'}`;
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  const parts =
    days > 0
      ? [unit(days, 'day'), hours > 0 ? unit(hours, 'hour') : null]
      : hours > 0
        ? [unit(hours, 'hour'), minutes > 0 ? unit(minutes, 'minute') : null]
        : [unit(minutes, 'minute')];
  return `in ${parts.filter(Boolean).join(' ')}`;
};
