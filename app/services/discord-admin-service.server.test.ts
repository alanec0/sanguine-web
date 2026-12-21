import { afterEach, describe, expect, it, vi } from 'vitest';
import { getGuildManager } from './discord-admin-service.server';

const GUILD = '500000000000000001';
const ADMINISTRATOR = '8';
const SEND_MESSAGES = '2048';

/** Discord, as far as the check reads it: the server and one member's roles. */
interface IFakeServer {
  owner?: string;
  everyone?: string;
  roles?: Record<string, string>;
  member?: string[] | null;
}

const discord = (server: IFakeServer) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.includes('/members/')
        ? server.member
          ? Response.json({ roles: server.member, nick: 'Nick' })
          : new Response(null, { status: 404 })
        : Response.json({
            owner_id: server.owner ?? 'someone-else',
            roles: [
              { id: GUILD, permissions: server.everyone ?? SEND_MESSAGES },
              ...Object.entries(server.roles ?? {}).map(
                ([id, permissions]) => ({ id, permissions }),
              ),
            ],
          }),
    ),
  );

describe('getGuildManager', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is the member who holds a role with Administrator', async () => {
    discord({
      roles: { admins: ADMINISTRATOR, players: SEND_MESSAGES },
      member: ['players', 'admins'],
    });
    expect(await getGuildManager('user-1', GUILD, null)).toEqual({
      roles: ['players', 'admins'],
      nick: 'Nick',
    });
  });

  it("is the server's owner, whatever their roles", async () => {
    discord({ owner: 'user-2', member: [] });
    expect(await getGuildManager('user-2', GUILD, null)).not.toBeNull();
  });

  it('is nobody whose roles lack it, and nobody who is not in the server', async () => {
    discord({
      roles: { admins: ADMINISTRATOR, players: SEND_MESSAGES },
      member: ['players'],
    });
    expect(await getGuildManager('user-3', GUILD, null)).toBeNull();

    discord({ roles: { admins: ADMINISTRATOR }, member: null });
    expect(await getGuildManager('user-4', GUILD, null)).toBeNull();
  });

  it('is the member who holds the role asked about, and nobody who lacks it', async () => {
    discord({ roles: { staff: SEND_MESSAGES }, member: ['staff'] });
    expect(await getGuildManager('user-6', GUILD, 'staff')).toEqual({
      roles: ['staff'],
      nick: 'Nick',
    });
    // Holding it is enough: the server's roles are not read
    expect(fetch).toHaveBeenCalledTimes(1);

    discord({ roles: { staff: SEND_MESSAGES }, member: ['players'] });
    expect(await getGuildManager('user-7', GUILD, 'staff')).toBeNull();
    // The same member, asked about with no role, holds nothing that counts
    discord({ roles: { staff: SEND_MESSAGES }, member: ['staff'] });
    expect(await getGuildManager('user-6', GUILD, null)).toBeNull();
  });

  it('asks Discord once a minute for one member, not on every request', async () => {
    discord({ roles: { admins: ADMINISTRATOR }, member: ['admins'] });
    await getGuildManager('user-5', GUILD, null);
    await getGuildManager('user-5', GUILD, null);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
