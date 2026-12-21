import * as process from 'process';
import { createCachedFetcher } from '~/utils/cached-fetcher';
import { trackOutbound } from '~/utils/outbound.server';

/**
 * Direct Discord REST calls made with the bot token (the same bot user as
 * sanguine-events). Used by the admin portal: staff-role checks at login, who
 * administers a bingo's own server, and the channel and role pickers.
 */
const DISCORD_API_URL = 'https://discord.com/api/v10';
const DISCORD_TIMEOUT_MS = 8_000;
// Roles and channels change rarely, and the admin race page re-runs its loader after
// every action; a short cache keeps those revalidations off Discord entirely.
const GUILD_STRUCTURE_TTL_MS = 5 * 60 * 1000;

const botToken = process.env.DISCORD_BOT_TOKEN ?? '';
/** Sanguine's own server. Staff checks and member names only ever read this one. */
export const HOME_GUILD_ID = process.env.DISCORD_SERVER_ID ?? '';
const guildId = HOME_GUILD_ID;

const GUILD_TEXT_CHANNEL = 0;
const ROLE_OVERWRITE = 0;
const MEMBER_OVERWRITE = 1;

const ADMINISTRATOR = 1n << 3n;
const VIEW_CHANNEL = 1n << 10n;
const SEND_MESSAGES = 1n << 11n;
const EMBED_LINKS = 1n << 14n;
// Everything the events bot needs to post roll/task announcements and
// approval messages (embeds + buttons) into a channel.
const REQUIRED_CHANNEL_PERMISSIONS = VIEW_CHANNEL | SEND_MESSAGES | EMBED_LINKS;

export interface IGuildMember {
  roles: string[];
  nick: string | null;
  user?: { username: string; global_name: string | null };
}

export interface IGuildTextChannel {
  id: string;
  name: string;
}

export interface IGuildRole {
  id: string;
  name: string;
}

/** A server the bot is in: Sanguine's own, or one hosting a multi-clan event. */
export interface IBotGuild {
  id: string;
  name: string;
}

interface IRawGuildRole {
  id: string;
  name: string;
  position: number;
  managed: boolean;
  permissions: string;
}

interface IPermissionOverwrite {
  id: string;
  type: number;
  allow: string;
  deny: string;
}

interface IRawGuildChannel {
  id: string;
  name: string;
  type: number;
  position: number;
  permission_overwrites?: IPermissionOverwrite[];
}

/** `/guilds/123/roles` → `GET /guilds/:id/roles` for the outbound metric label. */
const discordOp = (path: string): string =>
  `GET ${(path.split('?')[0] ?? path).replace(/\/\d{15,}/g, '/:id')}`;

const discordFetch = async (path: string): Promise<Response> =>
  trackOutbound('discord', discordOp(path), () =>
    fetch(`${DISCORD_API_URL}${path}`, {
      headers: { Authorization: `Bot ${botToken}` },
      signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
    }),
  );

const discordFetchJson = async <T>(path: string, what: string): Promise<T> => {
  const response = await discordFetch(path);
  if (!response.ok) {
    throw new Error(`Discord API returned ${response.status} fetching ${what}`);
  }
  return (await response.json()) as T;
};

// Both the role picker and the channel permission check read the guild's roles; one
// cached read serves both so a cold admin page costs Discord one roles call, not two.
const getRawGuildRoles = createCachedFetcher(
  'discordGuildRawRoles',
  (guild: string) =>
    discordFetchJson<IRawGuildRole[]>(`/guilds/${guild}/roles`, 'roles'),
  { ttlMs: GUILD_STRUCTURE_TTL_MS },
);

/** What a member is called in their server: its nickname for them, else their Discord name. */
export const memberDisplayName = (member: IGuildMember): string | null =>
  member.nick ?? member.user?.global_name ?? member.user?.username ?? null;

/** The member of a server (Sanguine's by default) for a Discord user id, or null when they're not in it. */
export const getGuildMember = async (
  discordId: string,
  guild = HOME_GUILD_ID,
): Promise<IGuildMember | null> => {
  const response = await discordFetch(`/guilds/${guild}/members/${discordId}`);
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(
      `Discord API returned ${response.status} fetching guild member`,
    );
  }
  return (await response.json()) as IGuildMember;
};

interface IRawGuild {
  owner_id: string;
  roles: IRawGuildRole[];
}

// Asked on every request someone from the bingo's server makes. Whoever lost the
// permission or the role keeps the page for a minute, and for ten more while
// Discord cannot be read.
const MANAGER_TTL_MS = 60 * 1000;
const MANAGER_STALE_MS = 10 * 60 * 1000;

const guildManagerFetcher = createCachedFetcher(
  'discordGuildManager',
  async (key: string): Promise<IGuildMember | null> => {
    const [guild, discordId, roleId] = key.split(':');
    const member = await getGuildMember(discordId, guild);
    if (!member || (roleId && member.roles.includes(roleId))) {
      return member;
    }
    const { owner_id: ownerId, roles } = await discordFetchJson<IRawGuild>(
      `/guilds/${guild}`,
      'guild',
    );
    const permissions = roles
      .filter(role => role.id === guild || member.roles.includes(role.id))
      .reduce((held, role) => held | BigInt(role.permissions), 0n);
    return ownerId === discordId || (permissions & ADMINISTRATOR) !== 0n
      ? member
      : null;
  },
  { ttlMs: MANAGER_TTL_MS, staleOnErrorMs: MANAGER_STALE_MS },
);

/**
 * The member, when they own that server, hold Administrator in it (whoever the
 * events bot takes `/bingoadmin` from there) or hold `roleId`, a bingo's
 * approver role. Null for anyone else.
 */
export const getGuildManager = (
  discordId: string,
  guild: string,
  roleId: string | null,
): Promise<IGuildMember | null> =>
  guildManagerFetcher(`${guild}:${discordId}:${roleId ?? ''}`);

interface IListedGuildMember {
  roles: string[];
  user: { id: string };
}

const MEMBER_PAGE = 1000;

// Needs the bot's Server Members intent
const listGuildMembers = async (after = '0'): Promise<IListedGuildMember[]> => {
  const page = await discordFetchJson<IListedGuildMember[]>(
    `/guilds/${guildId}/members?limit=${MEMBER_PAGE}&after=${after}`,
    'members',
  );
  const last = page.at(-1);
  return last && page.length === MEMBER_PAGE
    ? [...page, ...(await listGuildMembers(last.user.id))]
    : page;
};

/** Everyone in Sanguine's server holding a role, by Discord id. */
export const getGuildRoleHolderIds = async (
  roleId: string,
): Promise<string[]> =>
  (await listGuildMembers())
    .filter(member => member.roles.includes(roleId))
    .map(member => member.user.id);

// A member's name changes rarely, and the public bingo page asks on every view.
const MEMBER_NAME_TTL_MS = 10 * 60 * 1000;

const memberNameFetcher = createCachedFetcher(
  'discordGuildMemberName',
  async (discordId: string): Promise<string | null> => {
    const member = await getGuildMember(discordId);
    return member ? memberDisplayName(member) : null;
  },
  { ttlMs: MEMBER_NAME_TTL_MS },
);

/**
 * What these members are called in the server: their server nickname, else their
 * Discord name. Anyone not in the server, or whose lookup failed, is left out.
 */
export const getGuildMemberNames = async (
  discordIds: string[],
): Promise<Record<string, string>> => {
  const names = await Promise.all(
    discordIds.map(async id => ({
      id,
      name: await memberNameFetcher(id).catch(() => null),
    })),
  );
  return Object.fromEntries(
    names.flatMap(({ id, name }) => (name ? [[id, name]] : [])),
  );
};

const applyOverwrite = (
  permissions: bigint,
  overwrite: IPermissionOverwrite | undefined,
): bigint =>
  overwrite
    ? (permissions & ~BigInt(overwrite.deny)) | BigInt(overwrite.allow)
    : permissions;

/**
 * Discord's permission algorithm for one channel: base role permissions, then
 * @everyone / role / member overwrites in that order. Administrator bypasses
 * overwrites entirely.
 */
const botCanPostIn = (
  guild: string,
  channel: IRawGuildChannel,
  basePermissions: bigint,
  botUserId: string,
  botRoleIds: Set<string>,
): boolean => {
  if (basePermissions & ADMINISTRATOR) {
    return true;
  }
  const overwrites = channel.permission_overwrites ?? [];
  const roleOverwrites = overwrites.filter(
    overwrite =>
      overwrite.type === ROLE_OVERWRITE &&
      overwrite.id !== guild &&
      botRoleIds.has(overwrite.id),
  );
  const roleAllow = roleOverwrites.reduce(
    (allow, overwrite) => allow | BigInt(overwrite.allow),
    0n,
  );
  const roleDeny = roleOverwrites.reduce(
    (deny, overwrite) => deny | BigInt(overwrite.deny),
    0n,
  );
  const withEveryone = applyOverwrite(
    basePermissions,
    overwrites.find(
      overwrite => overwrite.type === ROLE_OVERWRITE && overwrite.id === guild,
    ),
  );
  const withRoles = (withEveryone & ~roleDeny) | roleAllow;
  const permissions = applyOverwrite(
    withRoles,
    overwrites.find(
      overwrite =>
        overwrite.type === MEMBER_OVERWRITE && overwrite.id === botUserId,
    ),
  );
  return (
    (permissions & REQUIRED_CHANNEL_PERMISSIONS) ===
    REQUIRED_CHANNEL_PERMISSIONS
  );
};

/**
 * Assignable guild roles for the team-role picker, in hierarchy order (highest
 * first, matching Discord's sidebar). @everyone and managed roles (bot and
 * integration roles) are excluded — neither makes sense as a team tag.
 */
const fetchGuildRoles = async (guild: string): Promise<IGuildRole[]> => {
  const roles = await getRawGuildRoles(guild);
  return roles
    .filter(role => role.id !== guild && !role.managed)
    .sort((a, b) => b.position - a.position)
    .map(({ id, name }) => ({ id, name }));
};

/**
 * Text channels the bot can actually post announcements in (View Channel,
 * Send Messages, Embed Links), in sidebar order — so the race create form
 * never offers a channel that would 500 at roll time.
 */
const fetchGuildTextChannels = async (
  guild: string,
): Promise<IGuildTextChannel[]> => {
  const [channels, roles, botUser] = await Promise.all([
    discordFetchJson<IRawGuildChannel[]>(
      `/guilds/${guild}/channels`,
      'channels',
    ),
    getRawGuildRoles(guild),
    discordFetchJson<{ id: string }>('/users/@me', 'bot user'),
  ]);
  const botMember = await discordFetchJson<{ roles: string[] }>(
    `/guilds/${guild}/members/${botUser.id}`,
    'bot guild member',
  );

  const rolePermissions = new Map(
    roles.map(role => [role.id, BigInt(role.permissions)]),
  );
  const botRoleIds = new Set(botMember.roles);
  // Base permissions = @everyone (role id === guild id) OR'd with every role the bot holds
  const basePermissions = botMember.roles.reduce(
    (permissions, roleId) => permissions | (rolePermissions.get(roleId) ?? 0n),
    rolePermissions.get(guild) ?? 0n,
  );

  return channels
    .filter(channel => channel.type === GUILD_TEXT_CHANNEL)
    .filter(channel =>
      botCanPostIn(guild, channel, basePermissions, botUser.id, botRoleIds),
    )
    .sort((a, b) => a.position - b.position)
    .map(({ id, name }) => ({ id, name }));
};

const guildRolesFetcher = createCachedFetcher(
  'discordGuildRoles',
  fetchGuildRoles,
  { ttlMs: GUILD_STRUCTURE_TTL_MS },
);

/** A server's roles (Sanguine's by default), cached for a few minutes; see `fetchGuildRoles`. */
export const getGuildRoles = (guild = HOME_GUILD_ID): Promise<IGuildRole[]> =>
  guildRolesFetcher(guild);

const guildTextChannelsFetcher = createCachedFetcher(
  'discordGuildTextChannels',
  fetchGuildTextChannels,
  { ttlMs: GUILD_STRUCTURE_TTL_MS },
);

/** A server's channels (Sanguine's by default), cached for a few minutes; see `fetchGuildTextChannels`. */
export const getGuildTextChannels = (
  guild = HOME_GUILD_ID,
): Promise<IGuildTextChannel[]> => guildTextChannelsFetcher(guild);

/** Read a server's roles and channels afresh next time: they were just changed. */
export const forgetGuildStructure = (guild: string): void =>
  [getRawGuildRoles, guildRolesFetcher, guildTextChannelsFetcher].forEach(
    fetcher => fetcher.forget(guild),
  );

const botGuildsFetcher = createCachedFetcher(
  'discordBotGuilds',
  async (): Promise<IBotGuild[]> =>
    (await discordFetchJson<IBotGuild[]>('/users/@me/guilds', 'bot guilds'))
      .map(({ id, name }) => ({ id, name }))
      // Sanguine's own first, then by name
      .sort(
        (a, b) =>
          Number(b.id === HOME_GUILD_ID) - Number(a.id === HOME_GUILD_ID) ||
          a.name.localeCompare(b.name),
      ),
  { ttlMs: GUILD_STRUCTURE_TTL_MS },
);

/** Every server the bot is in, Sanguine's own first: where a bingo can be hosted. */
export const getBotGuilds = (): Promise<IBotGuild[]> => botGuildsFetcher('all');
