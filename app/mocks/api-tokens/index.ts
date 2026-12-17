import { MOCK_USERS } from '~/mocks/fixtures.server';

// MOCK_MODE stand-in: every third member has made themselves a plugin token.
export const getApiTokenHolderIds = async (): Promise<string[]> =>
  MOCK_USERS.filter((_, index) => index % 3 === 0).map(user => user.discordId);
