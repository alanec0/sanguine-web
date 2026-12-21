import * as process from 'process';
import { trackOutbound } from '~/utils/outbound.server';
import type {
  ITileRace,
  ITileRaceStanding,
} from '~/services/tile-race-service.server';
import type { IBoardTileInput } from '~/utils/tile-race-board';
import type { IBingoBoardInput } from '~/utils/bingo-board';
import type {
  IBingo,
  IBingoDrop,
  IBingoEvent,
  IBingoLink,
  IBingoStanding,
} from '~/services/bingo-service.server';
import { HOME_BINGO_REF } from '~/utils/bingo-ref';
import { createCachedFetcher } from '~/utils/cached-fetcher';

/**
 * Client for the sanguine-events admin API (bearer service token). Every call
 * carries the acting staff member's Discord id in x-acting-user so the events
 * service attributes announcements and audits to a human, not to the website.
 */
const EVENTS_API_URL = process.env.EVENTS_API_URL ?? 'http://localhost:8080';
const EVENTS_API_TOKEN = process.env.EVENTS_API_TOKEN ?? '';
const EVENTS_API_TIMEOUT_MS = 10_000;

/** One approved submission — a drop — with who sent it and what they said it was. */
export interface IApprovedDrop {
  tileIndex: number;
  /** Tiered races: 1-based tier of the tile; null on classic */
  tier: number | null;
  submittedByDiscordId: string;
  note: string | null;
  submittedAt: string;
  approvedAt: string;
}

/** Admin standings carry member rosters; the public payload deliberately doesn't. */
export interface IAdminStanding extends ITileRaceStanding {
  memberDiscordIds: string[];
  /** Discord role announcements tag instead of pinging every member */
  roleId: string | null;
  /**
   * Every approved submission across the team's moves, oldest approval first —
   * counted tiles hold several where history keeps one. Absent on older API deploys.
   */
  approvedDrops?: IApprovedDrop[];
}

export interface IAdminTileRace extends Omit<ITileRace, 'standings'> {
  standings: IAdminStanding[];
  channels: {
    approvalsChannelId: string;
    announcementsChannelId: string;
  };
}

/**
 * A board definition as the events API accepts it: classic boards submit
 * diceSides + a flat tile list; tiered boards submit nested tiers of TASK
 * tiles (the die is derived from each tier's size, so no diceSides).
 */
export type IBoardDefinitionInput =
  | { diceSides: number; tiles: IBoardTileInput[] }
  | { tiers: IBoardTileInput[][] };

export interface ICreateRaceInput {
  name: string;
  board: IBoardDefinitionInput;
  approvalsChannelId: string;
  announcementsChannelId: string;
  /** When the event ends, as an exact instant (ISO) */
  endDate: string;
}

/** An expected rejection from the events API (validation, rule violations). */
export class EventsApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'EventsApiError';
  }
}

// An upload takes longer than a JSON call
const EVENTS_API_UPLOAD_TIMEOUT_MS = 30_000;

const adminRequest = async <T>(
  path: string,
  init?: {
    method?: string;
    body?: unknown;
    /** Sent as multipart instead of `body` */
    form?: FormData;
    actingUserId?: string;
    /** For a call known to be slow; an upload already gets longer */
    timeoutMs?: number;
  },
): Promise<T> => {
  const method = init?.method ?? 'POST';
  const response = await trackOutbound(
    'events-api',
    `${method} /admin${path
      .replace(/^\/bingos\/(?!current\b|latest\b)[^/]+/, '/bingos/:ref')
      .replace(/\/[^/]*\d[^/]*/g, '/:id')}`,
    () =>
      fetch(`${EVENTS_API_URL}/admin${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${EVENTS_API_TOKEN}`,
          ...(init?.actingUserId ? { 'x-acting-user': init.actingUserId } : {}),
          ...(init?.body !== undefined
            ? { 'Content-Type': 'application/json' }
            : {}),
        },
        body:
          init?.form ??
          (init?.body !== undefined ? JSON.stringify(init.body) : undefined),
        signal: AbortSignal.timeout(
          init?.timeoutMs ??
            (init?.form ? EVENTS_API_UPLOAD_TIMEOUT_MS : EVENTS_API_TIMEOUT_MS),
        ),
      }),
  );
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new EventsApiError(
      payload?.error ?? `Events API returned ${response.status}`,
      response.status,
    );
  }
  return (await response.json()) as T;
};

/**
 * The open race with rosters and admin-only config, or null when there isn't one.
 * Reads need no acting user — the public /tile-race page also uses this server-side
 * to resolve rosters, since the public API payload deliberately omits Discord ids.
 */
export const getAdminRace = async (): Promise<IAdminTileRace | null> => {
  try {
    return await adminRequest<IAdminTileRace>('/races/current', {
      method: 'GET',
    });
  } catch (e) {
    if (e instanceof EventsApiError && e.status === 404) {
      return null;
    }
    throw e;
  }
};

/**
 * The open race, or else the most recently completed one however long ago it
 * ended — the stats page outlives the event, where /races/current 404s the
 * moment a race completes. Null when no race was ever run (or the API predates
 * the route; both 404).
 */
export const getLatestAdminRace = async (): Promise<IAdminTileRace | null> => {
  try {
    return await adminRequest<IAdminTileRace>('/races/latest', {
      method: 'GET',
    });
  } catch (e) {
    if (e instanceof EventsApiError && e.status === 404) {
      return null;
    }
    throw e;
  }
};

export const createRace = (input: ICreateRaceInput, actingUserId: string) =>
  adminRequest<{ eventId: string }>('/races', {
    actingUserId,
    body: {
      name: input.name,
      board: input.board,
      approvalsChannelId: input.approvalsChannelId,
      announcementsChannelId: input.announcementsChannelId,
      endDate: input.endDate,
    },
  });

/**
 * Replace the board of the open race, draft or running. On a running race each
 * tile's sourceIndex tells the API which current tile it is, and every team's
 * moves are re-pointed in the same transaction; the API refuses to remove a
 * tile a team has landed on or to change the race mode. 409s if the board's
 * version moved since it was loaded (someone else saved first) rather than
 * silently overwriting their edits.
 */
export const updateBoard = (
  input: { board: IBoardDefinitionInput; version: number },
  actingUserId: string,
) =>
  adminRequest<{
    tileCount: number;
    taskCount: number;
    diceSides: number;
    version: number;
    /** Moves whose tile indexes were rewritten (0 on a draft) */
    remappedMoves: number;
  }>('/races/current/board', {
    method: 'PUT',
    actingUserId,
    body: {
      board: input.board,
      version: input.version,
    },
  });

export interface IUpdateRaceSettingsInput {
  /** When the event ends, as an exact instant (ISO); draft or running */
  endDate?: string;
  /** When a draft is expected to start (ISO), null to clear it; drafts only */
  plannedStart?: string | null;
  approvalsChannelId?: string;
  announcementsChannelId?: string;
}

/** Update race settings: the end date and/or the Discord channels. */
export const updateRaceSettings = (
  input: IUpdateRaceSettingsInput,
  actingUserId: string,
) =>
  adminRequest<{
    name: string;
    startDate: string;
    endDate: string;
    approvalsChannelId: string;
    announcementsChannelId: string;
  }>('/races/current', { method: 'PATCH', actingUserId, body: input });

export const startRace = (actingUserId: string) =>
  adminRequest<{ started: boolean; teamCount: number }>(
    '/races/current/start',
    { actingUserId },
  );

export const endRace = (actingUserId: string) =>
  adminRequest<IAdminTileRace>('/races/current/end', { actingUserId });

export const cancelRace = (actingUserId: string) =>
  adminRequest<{ cancelled: boolean }>('/races/current/cancel', {
    actingUserId,
  });

export const addTeam = (
  name: string,
  memberDiscordIds: string[],
  actingUserId: string,
  roleId?: string,
) =>
  adminRequest<{ teamId: string; name: string }>('/races/current/teams', {
    actingUserId,
    body: { name, memberDiscordIds, ...(roleId ? { roleId } : {}) },
  });

export const updateTeam = (
  name: string,
  // roleId: null clears the team's announcement role
  patch: { name?: string; memberDiscordIds?: string[]; roleId?: string | null },
  actingUserId: string,
) =>
  adminRequest<{
    name: string;
    memberDiscordIds: string[];
    roleId: string | null;
  }>(`/races/current/teams/${encodeURIComponent(name)}`, {
    method: 'PATCH',
    actingUserId,
    body: patch,
  });

export const removeTeam = (name: string, actingUserId: string) =>
  adminRequest<{ removed: boolean }>(
    `/races/current/teams/${encodeURIComponent(name)}`,
    { method: 'DELETE', actingUserId },
  );

export const moveTeam = (name: string, tile: number, actingUserId: string) =>
  adminRequest<{ tileIndex: number }>(
    `/races/current/teams/${encodeURIComponent(name)}/move`,
    { actingUserId, body: { tile } },
  );

export const completeTeamTask = (name: string, actingUserId: string) =>
  adminRequest<{ tileIndex: number }>(
    `/races/current/teams/${encodeURIComponent(name)}/complete`,
    { actingUserId },
  );

export const rerollTeam = (name: string, actingUserId: string) =>
  adminRequest<{ tileIndex: number }>(
    `/races/current/teams/${encodeURIComponent(name)}/reroll`,
    { actingUserId },
  );

// ----- bingo -----

/** One approved drop on a bingo tile, with who submitted it (admin payload only). */
export interface IBingoApprovedDrop extends IBingoDrop {
  submittedByDiscordId: string;
}

/** A drop a player sent in and what became of it. Admin payload only. */
export interface IBingoSubmission {
  tileIndex: number;
  submittedByDiscordId: string;
  item: string | null;
  note: string | null;
  submittedAt: string;
  status: 'WAITING' | 'APPROVED' | 'REJECTED';
  resolvedAt: string | null;
  /** Why staff rejected it, when they said */
  reason: string | null;
}

/** Admin standings carry member rosters and drop submitters; the public payload doesn't. */
export interface IAdminBingoStanding
  extends Omit<IBingoStanding, 'approvedDrops'> {
  memberDiscordIds: string[];
  /**
   * In-game names by Discord id, kept where teams are Discord roles: those
   * players are from other clans, so the clan's own records do not know them.
   * Absent on older API deploys.
   */
  memberNames?: Record<string, string>;
  /** Discord role announcements tag instead of pinging every member */
  roleId: string | null;
  approvedDrops: IBingoApprovedDrop[];
  /** Every drop the team sent in, newest first. Absent on older API deploys. */
  submissions?: IBingoSubmission[];
}

/** Where a bingo runs and who may approve: operational config, admin payload only. */
export interface IAdminBingoEvent extends IBingoEvent {
  /** The Discord server it runs in */
  guildId: string;
  /** A role in that server that may approve and reject, besides staff */
  approverRoleId: string | null;
  /** Teams are whoever holds each team's Discord role (a multi-clan bingo) */
  rosterFromRoles: boolean;
}

export interface IAdminBingo
  extends Omit<IBingo, 'event' | 'standings' | 'board'> {
  event: IAdminBingoEvent;
  board: IBingo['board'] & {
    /** Optimistic-concurrency token for board edits */
    version: number;
  };
  standings: IAdminBingoStanding[];
  channels: {
    approvalsChannelId: string;
    announcementsChannelId: string;
    /** Where each submitted drop is posted while it waits; null when nowhere */
    submissionsChannelId: string | null;
  };
}

export interface ICreateBingoInput {
  name: string;
  board: IBingoBoardInput;
  approvalsChannelId: string;
  announcementsChannelId: string;
  submissionsChannelId?: string;
  /** When the event ends, as an exact instant (ISO) */
  endDate: string;
  /** The Discord server it runs in; Sanguine's own when left out */
  guildId?: string;
  approverRoleId?: string;
  rosterFromRoles?: boolean;
}

const orNullOn404 = async <T>(request: Promise<T>): Promise<T | null> => {
  try {
    return await request;
  } catch (e) {
    if (e instanceof EventsApiError && e.status === 404) {
      return null;
    }
    throw e;
  }
};

const bingoUrl = (ref: string, rest = ''): string =>
  `/bingos/${encodeURIComponent(ref)}${rest}`;

/**
 * A bingo with rosters and admin-only config. By slug: that bingo whatever its
 * state, cancelled included. With no slug: Sanguine's open bingo. Null when
 * there is none.
 */
export const getAdminBingo = (
  ref: string = HOME_BINGO_REF,
): Promise<IAdminBingo | null> =>
  orNullOn404(adminRequest<IAdminBingo>(bingoUrl(ref), { method: 'GET' }));

/** What decides who may manage a bingo that runs in another server. */
export type IBingoAccess = Pick<IAdminBingoEvent, 'guildId' | 'approverRoleId'>;

// The approver role can be changed, and whoever lost it should lose the page
const BINGO_ACCESS_TTL_MS = 60 * 1000;

const bingoAccessFetcher = createCachedFetcher(
  'bingoAccess',
  async (slug: string): Promise<IBingoAccess | null> => {
    const event = (await getAdminBingo(slug))?.event;
    return event
      ? { guildId: event.guildId, approverRoleId: event.approverRoleId }
      : null;
  },
  // An unknown slug is asked about again next time: the bingo may have just
  // been made.
  { ttlMs: access => (access ? BINGO_ACCESS_TTL_MS : 0) },
);

/** A bingo's server and approver role, by slug; null when there is no such bingo. */
export const getBingoAccess = (slug: string): Promise<IBingoAccess | null> =>
  bingoAccessFetcher(slug);

/** Every bingo, newest first, with the server each runs in. */
export const getAdminBingos = (): Promise<IAdminBingoEvent[]> =>
  adminRequest<IAdminBingoEvent[]>('/bingos', { method: 'GET' });

/**
 * Sanguine's open bingo, or else its most recently completed one however long ago it
 * ended. Null when no bingo was ever run (or the API predates the route).
 */
export const getLatestAdminBingo = (): Promise<IAdminBingo | null> =>
  orNullOn404(adminRequest<IAdminBingo>('/bingos/latest', { method: 'GET' }));

/** Create a draft. Tiles may still be unnamed; the API refuses to start until they aren't. */
export const createBingo = (input: ICreateBingoInput, actingUserId: string) =>
  adminRequest<{ eventId: string; slug: string }>('/bingos', {
    actingUserId,
    body: input,
  });

/**
 * Replace the board of an open bingo, draft or running. Tiles sent back with
 * their id keep every team's progress. On a running bingo the API refuses to
 * change the grid size, to save an unnamed tile, or to remove a tile a team has
 * drops on. 409s if the board's version moved since it was loaded.
 */
export const updateBingoBoard = (
  ref: string,
  input: { board: IBingoBoardInput; version: number },
  actingUserId: string,
) =>
  adminRequest<{ size: number; tileCount: number; version: number }>(
    bingoUrl(ref, '/board'),
    { method: 'PUT', actingUserId, body: input },
  );

/** What the events service lets one staff member do that staff at large may not. */
export interface IAdminCapabilities {
  /** Turn a Discord server into one that can host a bingo between clans */
  serverSetup: boolean;
}

export const getAdminCapabilities = (actingUserId: string) =>
  adminRequest<IAdminCapabilities>('/capabilities', {
    method: 'GET',
    actingUserId,
  });

/** What setting a server up found and made; ids are that server's own. */
export interface IEventServerSetup {
  /** False when @everyone could already not view channels */
  everyoneHidden: boolean;
  staffRole: { id: string; created: boolean };
  channels: { name: string; id: string; created: boolean }[];
}

// A blank server is a dozen and more Discord calls, one after the other
const SERVER_SETUP_TIMEOUT_MS = 60_000;

/** Safe to repeat: roles and channels that exist are left as they are. */
export const setUpEventServer = (guildId: string, actingUserId: string) =>
  adminRequest<IEventServerSetup>(`/servers/${guildId}/setup`, {
    method: 'PUT',
    actingUserId,
    timeoutMs: SERVER_SETUP_TIMEOUT_MS,
  });

/**
 * Update bingo settings: the end, a draft's planned start, whether a draft's
 * board is on show, and/or the Discord channels.
 */
export const updateBingoSettings = (
  ref: string,
  input: IUpdateRaceSettingsInput & {
    /** Show a draft's board on the public page before the start */
    boardRevealed?: boolean;
    /** null stops the posts of submitted drops */
    submissionsChannelId?: string | null;
    /** null leaves approving, and the page, to staff and the server's admins */
    approverRoleId?: string | null;
    /** Start at the planned start (drafts) / end at the end by itself */
    autoStart?: boolean;
    autoEnd?: boolean;
    /** What the bingo says about itself; null clears, and links replace the list */
    rules?: string | null;
    links?: IBingoLink[];
    womCompetitionId?: number | null;
  },
  actingUserId: string,
) =>
  adminRequest<{
    name: string;
    startDate: string;
    endDate: string;
    approvalsChannelId: string;
    announcementsChannelId: string;
    submissionsChannelId: string | null;
  }>(bingoUrl(ref), { method: 'PATCH', actingUserId, body: input });

export const startBingo = (ref: string, actingUserId: string) =>
  adminRequest<{ started: boolean; teamCount: number }>(
    bingoUrl(ref, '/start'),
    { actingUserId },
  );

export const endBingo = (ref: string, actingUserId: string) =>
  adminRequest<IAdminBingo>(bingoUrl(ref, '/end'), { actingUserId });

export const cancelBingo = (ref: string, actingUserId: string) =>
  adminRequest<{ cancelled: boolean }>(bingoUrl(ref, '/cancel'), {
    actingUserId,
  });

export interface IAddBingoTeamInput {
  name: string;
  /** Empty where teams are Discord roles: the roster follows the role */
  memberDiscordIds: string[];
  /**
   * Announcements tag it, so a bingo team always has one. Left out where teams
   * are Discord roles, the events service makes the role and a team channel.
   */
  roleId?: string;
}

export const addBingoTeam = (
  ref: string,
  team: IAddBingoTeamInput,
  actingUserId: string,
) =>
  adminRequest<{ teamId: string; name: string; roleId: string | null }>(
    bingoUrl(ref, '/teams'),
    { actingUserId, body: team },
  );

/** A team's category and the channels in it; `created` marks what was just made. */
export interface ITeamChannels {
  name: string;
  channels: { name: string; id: string; created: boolean }[];
}

/**
 * Gives every team of a bingo whose teams are Discord roles its private
 * category and channels. Safe to repeat: only what a team lacks is made.
 */
export const setUpBingoTeamChannels = (ref: string, actingUserId: string) =>
  adminRequest<{ teams: ITeamChannels[] }>(bingoUrl(ref, '/team-channels'), {
    method: 'PUT',
    actingUserId,
    timeoutMs: SERVER_SETUP_TIMEOUT_MS,
  });

export const updateBingoTeam = (
  ref: string,
  name: string,
  // The role can be swapped, not cleared; a null colour goes back to the site's
  patch: {
    name?: string;
    memberDiscordIds?: string[];
    roleId?: string;
    color?: string | null;
  },
  actingUserId: string,
) =>
  adminRequest<{
    name: string;
    memberDiscordIds: string[];
    roleId: string | null;
  }>(bingoUrl(ref, `/teams/${encodeURIComponent(name)}`), {
    method: 'PATCH',
    actingUserId,
    body: patch,
  });

const teamIconUrl = (ref: string, name: string) =>
  bingoUrl(ref, `/teams/${encodeURIComponent(name)}/icon`);

/** Give a team its picture: a PNG, JPEG, WebP or GIF of 256 KB at most. */
export const setBingoTeamIcon = (
  ref: string,
  name: string,
  icon: File,
  actingUserId: string,
) => {
  const form = new FormData();
  form.append('icon', icon);
  return adminRequest<{ name: string; iconVersion: string | null }>(
    teamIconUrl(ref, name),
    { method: 'PUT', actingUserId, form },
  );
};

export const removeBingoTeamIcon = (
  ref: string,
  name: string,
  actingUserId: string,
) =>
  adminRequest<{ name: string; iconVersion: string | null }>(
    teamIconUrl(ref, name),
    { method: 'DELETE', actingUserId },
  );

export const removeBingoTeam = (
  ref: string,
  name: string,
  actingUserId: string,
) =>
  adminRequest<{ removed: boolean }>(
    bingoUrl(ref, `/teams/${encodeURIComponent(name)}`),
    { method: 'DELETE', actingUserId },
  );

/**
 * Override: set a team's approved count on one tile (0 clears it). Running
 * bingos only; the API announces the change and the team's new total.
 */
export const setBingoTileProgress = (
  ref: string,
  name: string,
  tileId: string,
  progress: number,
  actingUserId: string,
) =>
  adminRequest<{
    name: string;
    tileId: string;
    progress: number;
    tier: number;
    points: number;
  }>(
    bingoUrl(
      ref,
      `/teams/${encodeURIComponent(name)}/tiles/${tileId}/progress`,
    ),
    { method: 'PUT', actingUserId, body: { progress } },
  );

export interface ISubmitBingoDropInput {
  /** A tile id, its number on the board, or its name */
  tile: string;
  /** What dropped */
  item: string;
  note?: string;
  screenshot: File;
}

/**
 * A participant submits a drop for approval, exactly as `/bingo submit` does in
 * Discord: the events service finds their team, queues the drop and posts the
 * approval request with the screenshot. `discordId` is the participant, not staff.
 */
export const submitBingoDrop = (
  ref: string,
  discordId: string,
  { tile, item, note, screenshot }: ISubmitBingoDropInput,
) => {
  // The API reads the text fields that come before the file
  const form = new FormData();
  form.append('tile', tile);
  form.append('item', item);
  if (note) {
    form.append('note', note);
  }
  form.append('screenshot', screenshot);
  return adminRequest<{ submitted: boolean; team: string; tile: string }>(
    bingoUrl(ref, '/submissions'),
    { actingUserId: discordId, form },
  );
};
