import { MOCK_USERS } from './fixtures.server';
import type { IParticipantLink } from '../services/participant.server';

// MOCK_MODE stand-in for the participant cookie: every visitor is the first
// fixture member (on a team in both mock bingos). MOCK_SIGNED_OUT=1 shows the
// signed-out page; MOCK_PARTICIPANT_ID=<discord id> is anyone else, such as a
// guest from the multi-clan fixture (910000000000000001) or someone on no team.
export const getParticipantId = async (): Promise<string | null> =>
  process.env.MOCK_SIGNED_OUT === '1'
    ? null
    : process.env.MOCK_PARTICIPANT_ID ?? MOCK_USERS[0].discordId;

export const participantCookie = async (): Promise<string> => '';
export const clearedParticipantCookie = async (): Promise<string> => '';
// The mock token is the id of the bingo the link is for
export const verifyParticipantLink = (
  token: string,
): IParticipantLink | null =>
  token ? { discordId: MOCK_USERS[0].discordId, eventId: token } : null;
export const allowUpload = async (): Promise<boolean> => true;
