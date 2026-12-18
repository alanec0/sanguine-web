import * as process from 'process';
import { createCookie } from 'react-router';
import jwt from 'jsonwebtoken';
import { RateLimiterMemory } from 'rate-limiter-flexible';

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

export interface IParticipantLink {
  discordId: string;
  /** The bingo the link was issued for: it is good there and nowhere else */
  eventId: string;
}

const readCookie = async (
  request: Request,
): Promise<Partial<IParticipantLink>> => {
  const value: unknown = await cookie.parse(request.headers.get('Cookie'));
  if (typeof value !== 'object' || value === null) {
    return {};
  }
  const { discordId, eventId } = value as Partial<IParticipantLink>;
  return typeof discordId === 'string' && DISCORD_ID.test(discordId)
    ? { discordId, eventId }
    : {};
};

/**
 * The visitor's Discord id on this bingo's pages, or null when they have not
 * come through either door. Someone who came by personal link is known only on
 * the bingo it was for, so the link's sign-in ends with that bingo; Discord
 * sign-in is good on any.
 */
export const getParticipantId = async (
  request: Request,
  eventId: string,
): Promise<string | null> => {
  const { discordId, eventId: issuedFor } = await readCookie(request);
  return discordId && (issuedFor === undefined || issuedFor === eventId)
    ? discordId
    : null;
};

/**
 * The visitor's Discord id when they came through Sign in with Discord. A
 * personal link does not count: it can be passed on, so nothing beyond
 * submitting drops rests on one.
 */
export const getDiscordSignedInId = async (
  request: Request,
): Promise<string | null> => {
  const { discordId, eventId: issuedFor } = await readCookie(request);
  return discordId && issuedFor === undefined ? discordId : null;
};

/**
 * Set-Cookie value that signs the visitor in as this Discord account: on one
 * bingo's pages when `eventId` is given (a personal link), on any otherwise.
 */
export const participantCookie = (
  discordId: string,
  eventId?: string,
): Promise<string> => cookie.serialize({ discordId, eventId });

/** Set-Cookie value that signs the visitor out. */
export const clearedParticipantCookie = (): Promise<string> =>
  cookie.serialize('', { maxAge: 0 });

// What the events bot signs links for; a token minted for anything else is refused
const LINK_AUDIENCE = 'sanguine-bingo';
// The events bot issues no link under a shorter secret: one could be guessed
const MIN_LINK_SECRET_LENGTH = 32;

/**
 * Who a personal link was issued to and for which bingo, or null. Every way a
 * link can be bad (expired, edited, signed with another secret, not a link at
 * all) is the same null: the visitor is told to get a new one and nothing else.
 */
export const verifyParticipantLink = (
  token: string,
): IParticipantLink | null => {
  const secret = process.env.PARTICIPANT_LINK_SECRET;
  if (!secret || secret.length < MIN_LINK_SECRET_LENGTH) {
    return null;
  }
  try {
    const claims = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      audience: LINK_AUDIENCE,
    });
    return typeof claims === 'object' &&
      typeof claims.sub === 'string' &&
      DISCORD_ID.test(claims.sub) &&
      typeof claims.evt === 'string' &&
      claims.evt
      ? { discordId: claims.sub, eventId: claims.evt }
      : null;
  } catch {
    return null;
  }
};

// Uploads one participant may send in ten minutes. Counted by Discord account,
// never by address; a busy night of drops stays well under it.
const uploads = new RateLimiterMemory({ points: 20, duration: 10 * 60 });

/** Counts one upload against the participant; false once they are over the limit. */
export const allowUpload = (discordId: string): Promise<boolean> =>
  uploads.consume(discordId).then(
    () => true,
    () => false,
  );
