import { describe, expect, it } from 'vitest';
import {
  IBingoAdminPage,
  isOutsideAdminIntent,
  outsideAdminPage,
} from './bingo-admin-scope';

const CLAN_SERVER = '500000000000000002';

const staffPage: IBingoAdminPage = {
  bingo: {
    event: { slug: 'clan-clash', guildId: CLAN_SERVER },
  } as IBingoAdminPage['bingo'],
  channels: [{ id: 'c1', name: 'approvals' }],
  roles: [{ id: 'r1', name: 'Oblivion' }],
  members: [{ discordId: '900000000000000001', nickname: 'A Clan Member' }],
  dropSources: [],
  guilds: [
    { id: '500000000000000001', name: 'Sanguine' },
    { id: CLAN_SERVER, name: 'Clan Clash' },
    { id: '500000000000000003', name: 'Another event' },
  ],
  guildId: CLAN_SERVER,
  maySetUpServer: true,
  mayPickApprovers: true,
  approversManageBingo: true,
  publicPath: '/bingo/clan-clash',
  apiError: null,
};

describe('outsideAdminPage', () => {
  it("keeps the bingo and its own server, and drops the clan's roster and every other server", () => {
    expect(outsideAdminPage(staffPage)).toEqual({
      ...staffPage,
      members: [],
      guilds: [{ id: CLAN_SERVER, name: 'Clan Clash' }],
      maySetUpServer: false,
      mayPickApprovers: false,
    });
  });

  it("carries no server at all when the bingo could not be read, not Sanguine's", () => {
    const failed = outsideAdminPage({
      ...staffPage,
      bingo: null,
      guildId: '500000000000000001',
      apiError: 'Events API is unreachable',
    });
    expect(failed.guildId).toBe('');
    expect(failed.guilds).toEqual([]);
    expect(failed.apiError).toBe('Events API is unreachable');
  });
});

describe('isOutsideAdminIntent', () => {
  it('takes what acts on the bingo in the address', () => {
    for (const intent of [
      'updateboard',
      'addteam',
      'teamchannels',
      'updatesettings',
      'end',
    ]) {
      expect(isOutsideAdminIntent(intent)).toBe(true);
    }
  });

  it('refuses what acts on a server, and anything it has not heard of', () => {
    for (const intent of ['create', 'setupserver', 'a-new-intent', '']) {
      expect(isOutsideAdminIntent(intent)).toBe(false);
    }
  });
});
