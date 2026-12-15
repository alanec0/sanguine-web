import * as process from 'process';
import { trackOutbound } from '~/utils/outbound.server';
import type { IBingoTileItem } from '~/utils/bingo-board';
import { HOME_BINGO_REF } from '~/utils/bingo-ref';
import { createCachedFetcher } from '~/utils/cached-fetcher';

/**
 * Client for the sanguine-events public bingo endpoints (no auth). This module
 * owns only the I/O (and is swapped for app/mocks/bingo-service.server.ts under
 * MOCK_MODE); the shapes mirror the API's public bingo serializer.
 */
const EVENTS_API_URL = process.env.EVENTS_API_URL ?? 'http://localhost:8080';

// A hung connection must abort rather than hold every awaiting loader open.
const EVENTS_API_TIMEOUT_MS = 8_000;

/** One scoring step on a tile. */
export interface IBingoTier {
  /** 1-based */
  tier: number;
  /** Approved drops that reach this tier */
  quantity: number;
  /** What the tile is worth once here (the highest tier reached, not the sum) */
  points: number;
}

export interface IBingoTile {
  /** Stable id: board edits send it back, progress overrides address it */
  id: string;
  /** Grid position, row by row from 0 */
  index: number;
  /** 1-based */
  row: number;
  column: number;
  /** Empty on a draft tile nobody has filled in yet */
  name: string;
  description: string | null;
  imageUrl: string | null;
  /**
   * The drops that count, when the tile lists them: a submission must name one.
   * Empty (or absent, from an older events API) means the item is free text.
   */
  items?: IBingoTileItem[];
  /** How the editor built an "all drops except" list; empty for a plain one */
  itemSources?: string[];
  excludedItems?: IBingoTileItem[];
  /** Approved drops that max the tile out */
  quantity: number;
  tiers: IBingoTier[];
}

export type BingoLineKind = 'ROW' | 'COLUMN' | 'DIAGONAL';

/** A row, column, or diagonal a bingo is scored on. */
export interface IBingoLine {
  kind: BingoLineKind;
  /** 0-based row/column; diagonals: 0 runs ↘, 1 runs ↙ */
  index: number;
  tileIndexes: number[];
}

/** A line a team has a bingo on, with the tier and bonus it has reached. */
export interface IBingoTeamLine {
  kind: BingoLineKind;
  index: number;
  tier: number;
  points: number;
}

/** One team's standing on one tile. */
export interface IBingoTileStanding {
  tileId: string;
  tileIndex: number;
  /** Approved drops so far */
  progress: number;
  /** Tiers reached (0 = none yet) */
  tier: number;
  points: number;
  complete: boolean;
  /** Submissions for this tile waiting in the approvals channel */
  pendingSubmissions: number;
}

/** One approved drop on a tile. The submitter is admin-payload only. */
export interface IBingoDrop {
  tileId: string;
  tileIndex: number;
  /** What dropped, when the submitter said (absent on older API deploys) */
  item?: string | null;
  /** The game's item id, when the tile's list gave one */
  itemId?: number | null;
  note: string | null;
  submittedAt: string;
  approvedAt: string;
}

/** A team's score from one moment on, until its next change */
export interface IBingoScorePoint {
  at: string;
  points: number;
}

/**
 * A team and its board. Every team plays the same grid, but its progress is
 * its own: `tiles` is that team's state on each tile, in grid order.
 */
export interface IBingoStanding {
  teamId: string;
  name: string;
  /** 1-based, most points first */
  rank: number;
  points: number;
  tilePoints: number;
  /** Bonus points from completed rows, columns, and diagonals */
  linePoints: number;
  completedTiles: number;
  pendingSubmissions: number;
  lastProgressAt: string | null;
  tiles: IBingoTileStanding[];
  lines: IBingoTeamLine[];
  /** The score after each change to it, oldest first. Absent on older API deploys. */
  timeline?: IBingoScorePoint[];
  approvedDrops: IBingoDrop[];
  /** The colour staff gave the team ("#rrggbb"); null or absent, the site picks */
  color?: string | null;
  /** Set when the team has a picture: see `teamIconPath` */
  iconVersion?: string | null;
}

/** A bingo without its board or standings: the `event` of a bingo, and one entry of the list. */
/** Somewhere a bingo points its players: a rules document, a clan's Discord */
export interface IBingoLink {
  label: string;
  /** Always https: the events service takes nothing else */
  url: string;
}

export interface IBingoEvent {
  id: string;
  /** The bingo's address: /bingo/<slug> here, /bingos/<slug> on the API */
  slug: string;
  name: string;
  status: 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  startDate: string;
  endDate: string;
  /** The end is an exact date and time staff chose, not start + days */
  fixedEnd?: boolean;
  /** When staff expect to start a draft; null or absent when not set */
  plannedStart?: string | null;
  /** It starts at `plannedStart` / ends at `endDate` by itself */
  autoStart?: boolean;
  autoEnd?: boolean;
  /** Running past its end: no more drops are taken while staff resolve the last */
  timeUp?: boolean;
  /** The bingo's own rules, as plain text. Absent from a list of bingos. */
  rules?: string | null;
  links?: IBingoLink[];
  /** The Wise Old Man competition running beside it */
  womCompetitionId?: number | null;
}

export interface IBingo {
  event: IBingoEvent;
  board: {
    /** The grid is size x size */
    size: number;
    /**
     * False on a draft whose board staff have not revealed: the public read then
     * carries no tiles (the admin read always does). Absent from an older events API.
     */
    revealed?: boolean;
    tileCount: number;
    /** How many tiers the deepest tile has */
    tierCount: number;
    /** lineBonuses[t-1] = bonus for a line with every tile at tier t */
    lineBonuses: number[];
    maxPoints: number;
    tiles: IBingoTile[];
    lines: IBingoLine[];
  };
  standings: IBingoStanding[];
}

/** A public read of the events service: null for a 404, an error for any other failure. */
const publicFetch = async (
  path: string,
  label: string,
): Promise<Response | null> => {
  const response = await trackOutbound('events-api', `GET ${label}`, () =>
    fetch(`${EVENTS_API_URL}${path}`, {
      signal: AbortSignal.timeout(EVENTS_API_TIMEOUT_MS),
    }),
  );
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Events API returned ${response.status}`);
  }
  return response;
};

const publicRead = async <T>(path: string, label: string): Promise<T | null> =>
  ((await (await publicFetch(path, label))?.json()) ?? null) as T | null;

/**
 * A bingo by slug, for as long as it exists (cancelled ones are gone). With no
 * slug: Sanguine's open bingo, or its most recently completed one for a couple
 * of weeks after it ends. Null when there is none.
 */
export const getBingo = (
  ref: string = HOME_BINGO_REF,
): Promise<IBingo | null> =>
  publicRead<IBingo>(
    `/bingos/${encodeURIComponent(ref)}`,
    ref === HOME_BINGO_REF ? '/bingos/current' : '/bingos/:ref',
  );

export interface IBingoTeamIcon {
  contentType: string;
  /** The `iconVersion` these bytes are */
  version: string;
  data: Uint8Array;
}

// A picture changes only when staff upload another, which the page learns from
// the bingo itself (a new version, a new address): a minute here just keeps a
// crowd's first view from being one read each.
const readTeamIcon = createCachedFetcher(
  'bingo-team-icon',
  async (teamId: string): Promise<IBingoTeamIcon | null> => {
    const response = await publicFetch(
      `/teams/${teamId}/icon`,
      '/teams/:id/icon',
    );
    return (
      response && {
        contentType: response.headers.get('content-type') ?? '',
        version: (response.headers.get('etag') ?? '').replaceAll('"', ''),
        data: new Uint8Array(await response.arrayBuffer()),
      }
    );
  },
  { ttlMs: 60_000, maxEntries: 64 },
);

/**
 * A bingo team's picture, or null when it has none. Only what could be a team's
 * id is asked of the events service.
 */
export const getBingoTeamIcon = async (
  teamId: string,
): Promise<IBingoTeamIcon | null> =>
  /^[0-9a-f]{24}$/i.test(teamId) ? readTeamIcon(teamId) : null;

/** Every bingo that was not cancelled, newest first, in whichever server it ran. */
export const getBingos = async (): Promise<IBingoEvent[]> =>
  (await publicRead<IBingoEvent[]>('/bingos', '/bingos')) ?? [];
