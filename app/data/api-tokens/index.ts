import { prisma } from '~/utils/db.server';

/**
 * Who holds a personal token for the clan's API, which is what the RuneLite plugin signs in
 * with. Only the holder's id is read: the token's digest never leaves the database.
 */
export const getApiTokenHolderIds = async (): Promise<string[]> => {
  const rows = await prisma.apiTokens.findMany({ select: { discordId: true } });
  return rows.map(row => row.discordId);
};
