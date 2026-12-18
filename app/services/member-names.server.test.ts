import { describe, expect, it, vi } from 'vitest';
import { getGuildMemberNames } from '~/services/discord-admin-service.server';
import type { IAdminBingo } from '~/services/events-admin-service.server';
import { getBingoPeople } from './member-names.server';

vi.mock('~/services/discord-admin-service.server', () => ({
  HOME_GUILD_ID: 'home',
  getGuildMemberNames: vi.fn(async () => ({ outsider: 'Name In Sanguine' })),
}));
vi.mock('~/services/sanguine-service.server', () => ({
  cleanNickname: (nickname: string) => nickname,
}));
vi.mock('~/data/nicknames', () => ({
  getNicknames: async () => [{ discordId: 'member', nickname: 'Clan Nick' }],
}));

const bingoIn = (guildId: string, rosterFromRoles = false) =>
  ({
    event: { guildId, rosterFromRoles },
    standings: [{ memberNames: { outsider: 'Joined As' } }],
  }) as unknown as IAdminBingo;

describe('getBingoPeople', () => {
  it("names everyone from the clan's records and its Discord server in Sanguine's own bingo", async () => {
    const { nameByDiscordId, guestIds } = await getBingoPeople(
      bingoIn('home'),
      ['member', 'outsider'],
    );
    expect(nameByDiscordId).toEqual({
      member: 'Clan Nick',
      outsider: 'Name In Sanguine',
    });
    expect(guestIds.size).toBe(0);
  });

  it("asks Sanguine's Discord server about nobody for a bingo in another server, however its teams are filled", async () => {
    vi.mocked(getGuildMemberNames).mockClear();
    for (const fromRoles of [true, false]) {
      const { nameByDiscordId, guestIds } = await getBingoPeople(
        bingoIn('clan-server', fromRoles),
        ['member', 'outsider'],
      );
      expect(nameByDiscordId).toEqual({
        member: 'Clan Nick',
        outsider: 'Joined As',
      });
      expect([...guestIds]).toEqual(['outsider']);
    }
    expect(getGuildMemberNames).not.toHaveBeenCalled();
  });
});
