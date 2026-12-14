import type { IBingo, IBingoEvent } from '../services/bingo-service.server';
import type { IAdminBingo } from '../services/events-admin-service.server';
import { HOME_BINGO_REF } from '../utils/bingo-ref';
import { publicBingoEvent } from '../utils/bingo-view';
import {
  mockAdminBingo,
  mockDraftAdminBingo,
  mockMultiClanAdminBingo,
} from './bingo-fixture.server';

// MOCK_MODE stand-in for the public bingo endpoints: the shared fixtures with
// everything the real public serializer strips taken out (rosters, names,
// roles, drop submitters, the server, channel config, the board version).
const toPublic = (bingo: IAdminBingo): IBingo => ({
  event: publicBingoEvent(bingo.event),
  board: {
    size: bingo.board.size,
    tileCount: bingo.board.tileCount,
    tierCount: bingo.board.tierCount,
    lineBonuses: bingo.board.lineBonuses,
    maxPoints: bingo.board.maxPoints,
    tiles: bingo.board.tiles,
    lines: bingo.board.lines,
  },
  standings: bingo.standings.map(standing => ({
    teamId: standing.teamId,
    name: standing.name,
    rank: standing.rank,
    points: standing.points,
    tilePoints: standing.tilePoints,
    linePoints: standing.linePoints,
    completedTiles: standing.completedTiles,
    pendingSubmissions: standing.pendingSubmissions,
    lastProgressAt: standing.lastProgressAt,
    tiles: standing.tiles,
    lines: standing.lines,
    approvedDrops: standing.approvedDrops.map(drop => ({
      tileId: drop.tileId,
      tileIndex: drop.tileIndex,
      item: drop.item,
      note: drop.note,
      submittedAt: drop.submittedAt,
      approvedAt: drop.approvedAt,
    })),
  })),
});

// Same switches as the admin mock: MOCK_EMPTY_BINGO=1 serves nothing,
// MOCK_DRAFT_BINGO=1 a draft, MOCK_COMPLETED_BINGO=1 a finished bingo (which the
// public endpoint keeps serving after the admin "open" read has gone quiet).
const homeBingo = (): IAdminBingo | null => {
  if (process.env.MOCK_EMPTY_BINGO === '1') {
    return null;
  }
  if (process.env.MOCK_DRAFT_BINGO === '1') {
    return mockDraftAdminBingo;
  }
  return process.env.MOCK_COMPLETED_BINGO === '1'
    ? {
        ...mockAdminBingo,
        event: { ...mockAdminBingo.event, status: 'COMPLETED' },
      }
    : mockAdminBingo;
};

/** Every mock bingo, with its admin detail: the admin twin reads this too. */
export const mockBingos = (): IAdminBingo[] => [
  ...(process.env.MOCK_MULTI_CLAN_BINGO === '1'
    ? [mockMultiClanAdminBingo]
    : []),
  ...[homeBingo()].flatMap(bingo => (bingo ? [bingo] : [])),
];

export const getBingo = async (
  ref: string = HOME_BINGO_REF,
): Promise<IBingo | null> => {
  const bingo =
    ref === HOME_BINGO_REF
      ? homeBingo()
      : mockBingos().find(({ event }) => event.slug === ref);
  return bingo ? toPublic(bingo) : null;
};

export const getBingos = async (): Promise<IBingoEvent[]> =>
  mockBingos().map(({ event }) => publicBingoEvent(event));
