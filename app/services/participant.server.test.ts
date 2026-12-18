import { describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import {
  allowUpload,
  getDiscordSignedInId,
  getParticipantId,
  participantCookie,
  verifyParticipantLink,
} from './participant.server';

const SECRET = 'a-link-secret-of-thirty-two-chars';
const MEMBER = '900000000000000001';
const sign = (claims: object, secret = SECRET, audience = 'sanguine-bingo') =>
  jwt.sign(claims, secret, { subject: MEMBER, audience, expiresIn: '10m' });

const requestWith = (setCookie: string) =>
  new Request('http://localhost/bingo', {
    headers: { Cookie: setCookie.split(';')[0] },
  });

describe('verifyParticipantLink', () => {
  it('reads who a link is for and which bingo, and nothing from a bad one', () => {
    process.env.PARTICIPANT_LINK_SECRET = SECRET;
    expect(verifyParticipantLink(sign({ evt: 'event-1' }))).toEqual({
      discordId: MEMBER,
      eventId: 'event-1',
    });
    expect(verifyParticipantLink(sign({}))).toBeNull();
    expect(
      verifyParticipantLink(sign({ evt: 'event-1' }, SECRET, 'other')),
    ).toBeNull();
    expect(
      verifyParticipantLink(sign({ evt: 'event-1' }, 'x'.repeat(40))),
    ).toBeNull();
    expect(verifyParticipantLink('garbage')).toBeNull();
  });

  it('takes no link at all under a secret short enough to guess', () => {
    process.env.PARTICIPANT_LINK_SECRET = 'x'.repeat(31);
    expect(
      verifyParticipantLink(sign({ evt: 'event-1' }, 'x'.repeat(31))),
    ).toBeNull();
  });
});

describe('the participant cookie', () => {
  it('from a personal link is good on that bingo only', async () => {
    const request = requestWith(await participantCookie(MEMBER, 'event-1'));
    expect(await getParticipantId(request, 'event-1')).toBe(MEMBER);
    expect(await getParticipantId(request, 'event-2')).toBeNull();
  });

  it('from Discord sign-in is good on any bingo', async () => {
    const request = requestWith(await participantCookie(MEMBER));
    expect(await getParticipantId(request, 'event-1')).toBe(MEMBER);
    expect(await getParticipantId(request, 'event-2')).toBe(MEMBER);
  });

  it('counts as signed in with Discord only when it came from there', async () => {
    const signedIn = requestWith(await participantCookie(MEMBER));
    const linked = requestWith(await participantCookie(MEMBER, 'event-1'));
    expect(await getDiscordSignedInId(signedIn)).toBe(MEMBER);
    expect(await getDiscordSignedInId(linked)).toBeNull();
    expect(
      await getDiscordSignedInId(new Request('http://localhost/bingo')),
    ).toBeNull();
  });

  it('is nobody without one', async () => {
    expect(
      await getParticipantId(new Request('http://localhost/bingo'), 'event-1'),
    ).toBeNull();
  });
});

describe('allowUpload', () => {
  it('stops one participant after twenty uploads, and only them', async () => {
    const sent = await Promise.all(
      [...Array(21).keys()].map(() => allowUpload('uploader-1')),
    );
    expect(sent.filter(Boolean)).toHaveLength(20);
    expect(await allowUpload('uploader-1')).toBe(false);
    expect(await allowUpload('uploader-2')).toBe(true);
  });
});
