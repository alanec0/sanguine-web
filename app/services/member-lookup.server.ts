import {
  getUsersWithNicknames,
  ISanguineUserWithNickname,
} from '~/services/sanguine-service.server';
import { getAllUserAlts } from '~/data/user';
import { getClanFromWom } from '~/services/wom-api-service.server';
import { normalizeRsn } from '~/utils/collection-log';

export interface IRsnOwners {
  /** Normalized RSN (nickname or alt name) to the owning member's discordId. */
  discordIdByRsn: Map<string, string>;
  /**
   * The current roster: Users docs that carry a nickname, the same definition the members
   * page uses. Docs without one are stale (people who have left) and would otherwise inflate
   * counts and read as "not on WOM".
   */
  roster: ISanguineUserWithNickname[];
  /** Normalized in-game name to the name as the clan has it written. */
  nameByRsn: Map<string, string>;
}

export interface IRsnMemberBridge extends IRsnOwners {
  /** Normalized WOM display name to the account's clan role. */
  roleByRsn: Map<string, string>;
}

/** Which member owns each in-game name, from the clan's own records alone. */
export const getRsnOwners = async (): Promise<IRsnOwners> => {
  const [users, userAlts] = await Promise.all([
    getUsersWithNicknames(),
    getAllUserAlts(),
  ]);
  const roster = users.filter(user => user.nickname);
  const owned = [
    ...roster.map(user => [user.nickname ?? '', user.discordId] as const),
    ...userAlts.map(alt => [alt.altName, alt.discordId] as const),
  ];
  return {
    discordIdByRsn: new Map(
      owned.map(([name, discordId]) => [normalizeRsn(name), discordId]),
    ),
    nameByRsn: new Map(owned.map(([name]) => [normalizeRsn(name), name])),
    roster,
  };
};

/**
 * External trackers know RSNs; the site knows members. One bridge from
 * normalized RSN to discordId (via nicknames and alt names) and to WOM role,
 * so every page that renders tracker data links and ranks members the same
 * way. All three sources sit behind their own caches/mocks.
 */
export const getRsnMemberBridge = async (): Promise<IRsnMemberBridge> => {
  const [owners, womMembers] = await Promise.all([
    getRsnOwners(),
    getClanFromWom(),
  ]);
  return {
    ...owners,
    roleByRsn: new Map(
      womMembers.map(member => [
        normalizeRsn(member.player.displayName),
        member.role,
      ]),
    ),
  };
};
