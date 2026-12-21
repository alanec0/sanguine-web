import * as process from 'process';
import {
  createCookie,
  createCookieSessionStorage,
  redirect,
} from 'react-router';
import { Authenticator } from 'remix-auth';
import { OAuth2Strategy } from 'remix-auth-oauth2';
import {
  getGuildManager,
  getGuildMember,
  HOME_GUILD_ID,
  IGuildMember,
  memberDisplayName,
} from '~/services/discord-admin-service.server';
import { audit } from '~/services/audit.server';
import {
  getAdminBingos,
  getBingoAccess,
  type IBingoAccess,
} from '~/services/events-admin-service.server';
import {
  clearedParticipantCookie,
  getDiscordSignedInId,
  participantCookie,
} from '~/services/participant.server';
import {
  adminBingoPath,
  adminBingoSlug,
  bingoReturnPath,
} from '~/utils/bingo-ref';
import { isOpenBingo } from '~/utils/bingo-view';

/**
 * Discord OAuth for the admin portal. Anyone can complete Discord's side of the
 * dance (OAuth providers don't know about guild roles), but only staff (the same
 * roles the events bot honors) get a session: for anyone else completeDiscordLogin
 * writes none, flashes NOT_STAFF_MESSAGE and bounces to /login. requireStaff still
 * gates every /admin loader and action as defense in depth.
 *
 * The same dance is one of a bingo participant's two doors (see
 * participant.server.ts): started from a bingo page it returns there, and whoever
 * completes it is known by their Discord id, staff or not.
 */
export interface ISessionUser {
  discordId: string;
  username: string;
  avatarUrl: string | null;
  isStaff: boolean;
  /**
   * Admin, moderator, or owner: the staff roles minus event team. Gates the screens that
   * show member-level data (clan insights). Stamped at login like isStaff, so a session
   * minted before the flag existed reads as false until the member logs in again.
   */
  isModerator: boolean;
}

/** The fields of Discord's GET /users/@me this module reads. */
interface IDiscordUser {
  id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
}

interface ISessionData {
  user: ISessionUser;
}

interface ISessionFlashData {
  authError: string;
}

const isProduction = process.env.NODE_ENV === 'production';

// Same posture as the events API's token check: refuse to boot in production rather
// than sign staff sessions with a publicly known constant anyone could forge.
const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret && isProduction) {
  throw new Error('SESSION_SECRET must be set in production');
}

export const sessionStorage = createCookieSessionStorage<
  ISessionData,
  ISessionFlashData
>({
  cookie: {
    name: '__sanguine_admin',
    httpOnly: true,
    path: '/',
    sameSite: 'lax',
    secrets: [sessionSecret ?? 'dev-only-insecure-secret'],
    secure: isProduction,
    // Also bounds how long a revoked staff role keeps portal access, since isStaff is
    // stamped into the session at login.
    maxAge: 60 * 60 * 24 * 7,
  },
});

// Moderator-level roles; unset vars are ignored.
const moderatorRoleIds = [
  process.env.ADMIN_ROLE_ID,
  process.env.MOD_ROLE_ID,
  process.env.OWNER_ROLE_ID,
].filter((id): id is string => !!id);

// Any of these roles counts as event staff: the moderator roles plus event team.
const staffRoleIds = [
  ...moderatorRoleIds,
  ...[process.env.EVENT_TEAM_ROLE_ID].filter((id): id is string => !!id),
];

// Sentinel carried through the login error flash so /login can tell "wrong role"
// apart from a genuinely failed OAuth exchange.
export const NOT_STAFF_MESSAGE = 'not-staff';

const DISCORD_STRATEGY = 'discord';

const fetchDiscordUser = async (accessToken: string): Promise<IDiscordUser> => {
  const response = await fetch('https://discord.com/api/users/@me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw new Error(`Discord API returned ${response.status} fetching profile`);
  }
  return (await response.json()) as IDiscordUser;
};

const verifyDiscordUser = async (
  profile: IDiscordUser,
): Promise<ISessionUser> => {
  try {
    const member = await getGuildMember(profile.id);
    const isStaff =
      !!member && member.roles.some(role => staffRoleIds.includes(role));
    const isModerator =
      !!member && member.roles.some(role => moderatorRoleIds.includes(role));
    const username = member?.nick ?? profile.global_name ?? profile.username;
    audit('auth.login', {
      discordId: profile.id,
      username,
      isStaff,
      isModerator,
    });
    return {
      discordId: profile.id,
      username,
      avatarUrl: profile.avatar
        ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png?size=64`
        : null,
      isStaff,
      isModerator,
    };
  } catch (error) {
    // The callback turns this into a flashed error on /login; make sure the real
    // cause also lands in the server log.
    audit('auth.login_failed', {
      discordId: profile.id,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
};

const authenticator = new Authenticator<ISessionUser>().use(
  new OAuth2Strategy<ISessionUser>(
    {
      // Holds the OAuth state and PKCE verifier between the redirect to Discord and
      // the callback; only the /auth routes ever need it.
      cookie: {
        name: '__sanguine_oauth',
        path: '/auth',
        httpOnly: true,
        sameSite: 'Lax',
        maxAge: 60 * 10,
        ...(isProduction ? { secure: true as const } : {}),
      },
      clientId: process.env.DISCORD_CLIENT_ID ?? '',
      clientSecret: process.env.DISCORD_CLIENT_SECRET ?? '',
      authorizationEndpoint: 'https://discord.com/oauth2/authorize',
      tokenEndpoint: 'https://discord.com/api/oauth2/token',
      redirectURI:
        process.env.DISCORD_CALLBACK_URL ??
        'http://localhost:5173/auth/discord/callback',
      scopes: ['identify'],
    },
    async ({ tokens }) =>
      verifyDiscordUser(await fetchDiscordUser(tokens.accessToken())),
  ),
  DISCORD_STRATEGY,
);

const getSession = (request: Request) =>
  sessionStorage.getSession(request.headers.get('Cookie'));

// The bingo page a sign-in started from, kept across the trip to Discord
const returnToCookie = createCookie('__sanguine_return', {
  path: '/auth',
  httpOnly: true,
  sameSite: 'lax',
  maxAge: 60 * 10,
  secure: isProduction,
});

/**
 * Starts the Discord dance: always throws the redirect to Discord's consent screen.
 * A `returnTo` field naming a bingo page is where the visitor lands afterwards.
 */
export const beginDiscordLogin = async (request: Request): Promise<never> => {
  const returnTo = bingoReturnPath(
    (await request.clone().formData()).get('returnTo'),
  );
  try {
    await authenticator.authenticate(DISCORD_STRATEGY, request);
  } catch (thrown) {
    if (thrown instanceof Response) {
      // Always written, so a stale one never sends a staff login to a bingo page
      thrown.headers.append(
        'Set-Cookie',
        await returnToCookie.serialize(
          returnTo ?? '',
          returnTo ? {} : { maxAge: 0 },
        ),
      );
    }
    throw thrown;
  }
  // authenticate only returns on the callback leg, which never reaches here.
  throw redirect('/login');
};

// Who manages a bingo in another server besides staff: that server's
// Administrators and whoever holds the bingo's approver role there. With no home
// server set, Sanguine's own bingo could not be told apart.
const managerOf = (
  discordId: string,
  { guildId, approverRoleId }: IBingoAccess,
): Promise<IGuildMember | null> =>
  HOME_GUILD_ID && guildId !== HOME_GUILD_ID
    ? getGuildManager(discordId, guildId, approverRoleId)
    : Promise.resolve(null);

/** The member, when they may manage that bingo without being staff; else null. */
const getBingoManager = async (
  discordId: string,
  slug: string,
): Promise<IGuildMember | null> => {
  try {
    const access = await getBingoAccess(slug);
    return access ? await managerOf(discordId, access) : null;
  } catch (error) {
    audit('auth.check_failed', {
      discordId,
      bingo: slug,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
};

/** The admin page of an open bingo they manage without being staff; else null. */
const getManagedBingoPath = async (
  discordId: string,
): Promise<string | null> => {
  try {
    const open = (await getAdminBingos()).filter(isOpenBingo);
    const managers = await Promise.all(
      open.map(event => managerOf(discordId, event)),
    );
    const managed = open.find((_, index) => managers[index]);
    return managed ? adminBingoPath(managed.slug) : null;
  } catch (error) {
    audit('auth.check_failed', {
      discordId,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
};

/**
 * Finishes the dance on the callback. Whoever completes it is signed in as a
 * bingo participant. Staff also get a session and land on /admin, or back on the
 * page they started from. Anyone else gets no session: they return to the bingo
 * page they started from, or to a bingo admin page requireBingoAdmin lets them
 * manage (the one they asked for, or from /admin the one they have), or to
 * /login with NOT_STAFF_MESSAGE flashed.
 */
export const completeDiscordLogin = async (
  request: Request,
): Promise<Response> => {
  const session = await getSession(request);
  const returnTo = bingoReturnPath(
    await returnToCookie.parse(request.headers.get('Cookie')),
  );
  try {
    const user = await authenticator.authenticate(DISCORD_STRATEGY, request);
    const headers = new Headers();
    headers.append('Set-Cookie', await participantCookie(user.discordId));
    headers.append(
      'Set-Cookie',
      await returnToCookie.serialize('', { maxAge: 0 }),
    );
    if (user.isStaff) {
      session.set('user', user);
      headers.append('Set-Cookie', await sessionStorage.commitSession(session));
      return redirect(returnTo ?? '/admin', { headers });
    }
    const adminSlug = returnTo ? adminBingoSlug(returnTo) : null;
    // A bingo page takes anyone; a bingo's admin page, whoever manages it
    const landing =
      adminSlug && !(await getBingoManager(user.discordId, adminSlug))
        ? null
        : returnTo ?? (await getManagedBingoPath(user.discordId));
    if (!landing) {
      throw new Error(NOT_STAFF_MESSAGE);
    }
    return redirect(landing, { headers });
  } catch (error) {
    if (error instanceof Response) {
      throw error;
    }
    session.flash(
      'authError',
      error instanceof Error ? error.message : 'Unknown error',
    );
    return redirect('/login', {
      headers: { 'Set-Cookie': await sessionStorage.commitSession(session) },
    });
  }
};

/**
 * The reason the last login attempt failed, if any, read once: the returned cookie
 * header clears the flash and must be sent with the response.
 */
export const consumeLoginError = async (
  request: Request,
): Promise<{ authError: string | null; setCookie: string }> => {
  const session = await getSession(request);
  const authError = session.get('authError') ?? null;
  return { authError, setCookie: await sessionStorage.commitSession(session) };
};

/**
 * Clears the session, and the Discord sign-in a bingo's admin page goes by, and
 * redirects.
 */
export const logout = async (
  request: Request,
  redirectTo: string,
): Promise<Response> => {
  const headers = new Headers();
  headers.append(
    'Set-Cookie',
    await sessionStorage.destroySession(await getSession(request)),
  );
  headers.append('Set-Cookie', await clearedParticipantCookie());
  return redirect(redirectTo, { headers });
};

export const getSessionUser = async (
  request: Request,
): Promise<ISessionUser | null> =>
  (await getSession(request)).get('user') ?? null;

/**
 * The logged-in staff member, or a redirect to /login (with ?denied for non-staff).
 * Non-staff sessions are no longer minted at login, so the isStaff branch is
 * defense in depth: it covers sessions issued before that change and any future
 * regression in the verify callback.
 */
export const requireStaff = async (request: Request): Promise<ISessionUser> => {
  const user = await getSessionUser(request);
  if (!user) {
    throw redirect('/login');
  }
  if (!user.isStaff) {
    // A signed-in non-staff account reaching for /admin is worth an audit line;
    // anonymous visitors bounced to /login are just traffic.
    audit('auth.denied', {
      discordId: user.discordId,
      username: user.username,
      path: new URL(request.url).pathname,
    });
    throw redirect('/login?denied=1');
  }
  return user;
};

/**
 * Who may manage a bingo: staff, or for a bingo in another server an
 * Administrator of that server or a holder of the bingo's approver role there,
 * signed in with Discord. Those hold no session: Discord is asked on every
 * request, for that one bingo. With no slug this is requireStaff.
 */
export const requireBingoAdmin = async (
  request: Request,
  slug: string | undefined,
): Promise<ISessionUser> => {
  const user = await getSessionUser(request);
  if (user?.isStaff || !slug) {
    return requireStaff(request);
  }
  const discordId = await getDiscordSignedInId(request);
  const member = discordId && (await getBingoManager(discordId, slug));
  if (!discordId || !member) {
    if (discordId) {
      audit('auth.denied', {
        discordId,
        path: new URL(request.url).pathname,
      });
    }
    // The callback is where a refusal is told; staff whose session ran out
    // just land back here
    throw redirect(
      `/login?returnTo=${encodeURIComponent(adminBingoPath(slug))}`,
    );
  }
  return {
    discordId,
    username: memberDisplayName(member) ?? discordId,
    avatarUrl: null,
    isStaff: false,
    isModerator: false,
  };
};

/**
 * The logged-in moderator/admin/owner, or a redirect: anonymous and non-staff go through
 * requireStaff's handling; event team lands back on /admin with a notice. Use on every
 * loader and action of a moderator-only screen, including its resource routes.
 */
export const requireModerator = async (
  request: Request,
): Promise<ISessionUser> => {
  const user = await requireStaff(request);
  if (typeof user.isModerator !== 'boolean') {
    // Minted before isModerator existed: not a denial, just a cookie that predates the flag.
    // Clear it and send them through login so the real roles get stamped.
    audit('auth.stale_session', {
      discordId: user.discordId,
      username: user.username,
      path: new URL(request.url).pathname,
    });
    throw await logout(request, '/login');
  }
  if (!user.isModerator) {
    audit('auth.denied', {
      discordId: user.discordId,
      username: user.username,
      path: new URL(request.url).pathname,
      reason: 'moderator-only',
    });
    throw redirect('/admin?denied=moderator');
  }
  return user;
};
