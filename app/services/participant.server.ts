import * as process from 'process';
import { createCookie } from 'react-router';
import jwt from 'jsonwebtoken';

/**
 * Who a visitor is on Discord, for taking part in a bingo (submitting drops).
 * Separate from the staff session: it grants nothing but "this is that Discord
 * account", so anyone gets one. Two doors lead here: a personal link the events
 * bot hands out inside the bingo's server, and Sign in with Discord.
 */
const isProduction = process.env.NODE_ENV === 'production';
const DISCORD_ID = /^\d{5,25}$/;

const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret && isProduction) {
  throw new Error('SESSION_SECRET must be set in production');
}

const cookie = createCookie('__sanguine_player', {
  httpOnly: true,
  path: '/',
  // Lax: another site's form post never carries it
  sameSite: 'lax',
  secrets: [sessionSecret ?? 'dev-only-insecure-secret'],
  secure: isProduction,
  maxAge: 60 * 60 * 24 * 30,
});

/** The visitor's Discord id, or null when they have not come through either door. */
export const getParticipantId = async (
  request: Request,
): Promise<string | null> => {
  const value: unknown = await cookie.parse(request.headers.get('Cookie'));
  return typeof value === 'string' && DISCORD_ID.test(value) ? value : null;
};

/** Set-Cookie value that signs the visitor in as this Discord account. */
export const participantCookie = (discordId: string): Promise<string> =>
  cookie.serialize(discordId);

/** Set-Cookie value that signs the visitor out. */
export const clearedParticipantCookie = (): Promise<string> =>
  cookie.serialize('', { maxAge: 0 });

// What the events bot signs links for; a token minted for anything else is refused
const LINK_AUDIENCE = 'sanguine-bingo';

/**
 * The Discord id a personal link was issued to, or null. Every way a link can be
 * bad (expired, edited, signed with another secret, not a link at all) is the
 * same null: the visitor is told to get a new one and nothing else.
 */
export const verifyParticipantLink = (token: string): string | null => {
  const secret = process.env.PARTICIPANT_LINK_SECRET;
  if (!secret) {
    return null;
  }
  try {
    const claims = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      audience: LINK_AUDIENCE,
    });
    return typeof claims === 'object' &&
      typeof claims.sub === 'string' &&
      DISCORD_ID.test(claims.sub)
      ? claims.sub
      : null;
  } catch {
    return null;
  }
};
