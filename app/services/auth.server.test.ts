import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getGuildManager } from '~/services/discord-admin-service.server';
import {
  getAdminBingos,
  getBingoAccess,
} from '~/services/events-admin-service.server';
import {
  participantCookie,
  type IParticipantLink,
} from '~/services/participant.server';
import { audit } from '~/services/audit.server';
import {
  completeDiscordLogin,
  logout,
  requireBingoAdmin,
  sessionStorage,
} from './auth.server';

// Discord's side of the sign-in, which these tests take as done
const authenticate = vi.hoisted(() => vi.fn());
vi.mock('remix-auth', () => ({
  Authenticator: class {
    authenticate = authenticate;
    use() {
      return this;
    }
  },
}));

vi.mock('~/services/discord-admin-service.server', async importOriginal => ({
  ...(await importOriginal<
    typeof import('~/services/discord-admin-service.server')
  >()),
  HOME_GUILD_ID: 'home',
  getGuildMember: vi.fn(),
  getGuildManager: vi.fn(),
}));
vi.mock('~/services/events-admin-service.server', () => ({
  getAdminBingos: vi.fn(),
  getBingoAccess: vi.fn(),
}));
vi.mock('~/services/audit.server', () => ({ audit: vi.fn() }));

const ADMIN = '900000000000000001';
const PAGE = 'http://localhost/admin/bingo/clan-clash';

interface IVisitorCookies {
  staff?: boolean;
  discord?: Partial<IParticipantLink>;
}

const visitor = async (cookies: IVisitorCookies = {}) => {
  const session = await sessionStorage.getSession();
  session.set('user', {
    discordId: 'staff-1',
    username: 'Staff',
    avatarUrl: null,
    isStaff: true,
    isModerator: false,
  });
  const set = [
    cookies.staff ? await sessionStorage.commitSession(session) : '',
    cookies.discord?.discordId
      ? await participantCookie(
          cookies.discord.discordId,
          cookies.discord.eventId,
        )
      : '',
  ];
  return new Request(PAGE, {
    headers: {
      Cookie: set
        .filter(Boolean)
        .map(cookie => cookie.split(';')[0])
        .join('; '),
    },
  });
};

/** Where the visitor is sent instead, or undefined when they are let in. */
const sentTo = (request: Request, slug: string | undefined) =>
  requireBingoAdmin(request, slug).then(
    () => undefined,
    (thrown: Response) => thrown.headers.get('Location'),
  );

const LOGIN = '/login?returnTo=%2Fadmin%2Fbingo%2Fclan-clash';

const CLAN_CLASH = { guildId: 'clan-server', approverRoleId: 'staff-role' };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getBingoAccess).mockResolvedValue(CLAN_CLASH);
  vi.mocked(getGuildManager).mockResolvedValue({
    roles: [],
    nick: 'Clan Admin',
  });
});

describe('requireBingoAdmin', () => {
  it('lets staff manage any bingo without asking Discord', async () => {
    const request = await visitor({ staff: true });
    await expect(
      requireBingoAdmin(request, 'clan-clash'),
    ).resolves.toMatchObject({ discordId: 'staff-1', isStaff: true });
    await expect(requireBingoAdmin(request, undefined)).resolves.toMatchObject({
      isStaff: true,
    });
    expect(getGuildManager).not.toHaveBeenCalled();
  });

  it("lets an Administrator of the bingo's server, or a holder of its approver role, manage that bingo, as nobody's staff", async () => {
    const request = await visitor({ discord: { discordId: ADMIN } });
    await expect(requireBingoAdmin(request, 'clan-clash')).resolves.toEqual({
      discordId: ADMIN,
      username: 'Clan Admin',
      avatarUrl: null,
      isStaff: false,
      isModerator: false,
    });
    expect(getGuildManager).toHaveBeenCalledWith(
      ADMIN,
      'clan-server',
      'staff-role',
    );
  });

  it('gives them nothing without a bingo: the desk and every other screen are for staff', async () => {
    const request = await visitor({ discord: { discordId: ADMIN } });
    expect(await sentTo(request, undefined)).toBe('/login');
    expect(getGuildManager).not.toHaveBeenCalled();
  });

  it("sends back to sign-in anyone who manages nothing there, or who asks for Sanguine's own bingo or one that does not exist", async () => {
    const request = await visitor({ discord: { discordId: ADMIN } });
    vi.mocked(getGuildManager).mockResolvedValueOnce(null);
    expect(await sentTo(request, 'clan-clash')).toBe(LOGIN);

    vi.mocked(getBingoAccess).mockResolvedValueOnce({
      ...CLAN_CLASH,
      guildId: 'home',
    });
    expect(await sentTo(request, 'clan-clash')).toBe(LOGIN);

    vi.mocked(getBingoAccess).mockResolvedValueOnce(null);
    expect(await sentTo(request, 'clan-clash')).toBe(LOGIN);
    expect(getGuildManager).toHaveBeenCalledTimes(1);
  });

  it('refuses when Discord or the events service cannot be asked, and says so in the log', async () => {
    const request = await visitor({ discord: { discordId: ADMIN } });
    vi.mocked(getGuildManager).mockRejectedValueOnce(new Error('down'));
    expect(await sentTo(request, 'clan-clash')).toBe(LOGIN);
    vi.mocked(getBingoAccess).mockRejectedValueOnce(new Error('down'));
    expect(await sentTo(request, 'clan-clash')).toBe(LOGIN);
    expect(audit).toHaveBeenCalledWith('auth.check_failed', {
      discordId: ADMIN,
      bingo: 'clan-clash',
      error: 'down',
    });
  });

  it('takes Sign in with Discord only: a personal link can be passed on', async () => {
    const linked = await visitor({
      discord: { discordId: ADMIN, eventId: 'event-1' },
    });
    expect(await sentTo(linked, 'clan-clash')).toBe(LOGIN);
    expect(await sentTo(await visitor(), 'clan-clash')).toBe(LOGIN);
    expect(getGuildManager).not.toHaveBeenCalled();
  });
});

describe('completeDiscordLogin', () => {
  const bingo = (slug: string, status: string, guildId = 'clan-server') =>
    ({ ...CLAN_CLASH, slug, status, guildId }) as Awaited<
      ReturnType<typeof getAdminBingos>
    >[number];

  /** Where someone who is not staff lands after signing in from /admin. */
  const landing = async () => {
    authenticate.mockResolvedValue({ discordId: ADMIN, isStaff: false });
    const response = await completeDiscordLogin(
      new Request('http://localhost/auth/discord/callback'),
    );
    return response.headers.get('Location');
  };

  it('lands them on the open bingo they manage, asking only about open bingos in other servers', async () => {
    vi.mocked(getAdminBingos).mockResolvedValue([
      bingo('last-year', 'COMPLETED'),
      bingo('sanguine-bingo', 'ACTIVE', 'home'),
      bingo('clan-clash', 'DRAFT'),
    ]);
    expect(await landing()).toBe('/admin/bingo/clan-clash');
    expect(getGuildManager).toHaveBeenCalledTimes(1);
    expect(getGuildManager).toHaveBeenCalledWith(
      ADMIN,
      'clan-server',
      'staff-role',
    );
  });

  it('turns them away when they manage none, or when that cannot be asked', async () => {
    vi.mocked(getAdminBingos).mockResolvedValue([bingo('clan-clash', 'DRAFT')]);
    vi.mocked(getGuildManager).mockResolvedValueOnce(null);
    expect(await landing()).toBe('/login');

    vi.mocked(getAdminBingos).mockRejectedValueOnce(new Error('down'));
    expect(await landing()).toBe('/login');
  });
});

describe('logout', () => {
  it('ends the Discord sign-in too: it opens a bingo admin page by itself', async () => {
    const request = await visitor({
      staff: true,
      discord: { discordId: ADMIN },
    });
    const cleared = (await logout(request, '/')).headers.getSetCookie();
    const signedOut = new Request(PAGE, {
      headers: { Cookie: cleared.map(c => c.split(';')[0]).join('; ') },
    });
    expect(await sentTo(signedOut, 'clan-clash')).toBe(LOGIN);
    expect(getGuildManager).not.toHaveBeenCalled();
  });
});
