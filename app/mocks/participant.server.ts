import { MOCK_USERS } from './fixtures.server';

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
export const verifyParticipantLink = (): string | null =>
  MOCK_USERS[0].discordId;
