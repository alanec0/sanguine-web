import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getGuildAdministrator } from '~/services/discord-admin-service.server';
import { getBingoGuildId } from '~/services/events-admin-service.server';
import {
  participantCookie,
  type IParticipantLink,
} from '~/services/participant.server';
import { audit } from '~/services/audit.server';
import { logout, requireBingoAdmin, sessionStorage } from './auth.server';

vi.mock('~/services/discord-admin-service.server', async importOriginal => ({
  ...(await importOriginal<
    typeof import('~/services/discord-admin-service.server')
  >()),
  HOME_GUILD_ID: 'home',
  getGuildMember: vi.fn(),
  getGuildAdministrator: vi.fn(),
}));
vi.mock('~/services/events-admin-service.server', () => ({
  getBingoGuildId: vi.fn(),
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

describe('requireBingoAdmin', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getBingoGuildId).mockResolvedValue('clan-server');
    vi.mocked(getGuildAdministrator).mockResolvedValue({
      roles: [],
      nick: 'Clan Admin',
    });
  });

  it('lets staff manage any bingo without asking Discord', async () => {
    const request = await visitor({ staff: true });
    await expect(
      requireBingoAdmin(request, 'clan-clash'),
    ).resolves.toMatchObject({ discordId: 'staff-1', isStaff: true });
    await expect(requireBingoAdmin(request, undefined)).resolves.toMatchObject({
      isStaff: true,
    });
    expect(getGuildAdministrator).not.toHaveBeenCalled();
  });

  it("lets an Administrator of the bingo's server manage that bingo, as nobody's staff", async () => {
    const request = await visitor({ discord: { discordId: ADMIN } });
    await expect(requireBingoAdmin(request, 'clan-clash')).resolves.toEqual({
      discordId: ADMIN,
      username: 'Clan Admin',
      avatarUrl: null,
      isStaff: false,
      isModerator: false,
    });
    expect(getGuildAdministrator).toHaveBeenCalledWith(ADMIN, 'clan-server');
  });

  it('gives them nothing without a bingo: the desk and every other screen are for staff', async () => {
    const request = await visitor({ discord: { discordId: ADMIN } });
    expect(await sentTo(request, undefined)).toBe('/login');
    expect(getGuildAdministrator).not.toHaveBeenCalled();
  });

  it("sends back to sign-in anyone who is not an Administrator there, or who asks for Sanguine's own bingo or one that does not exist", async () => {
    const request = await visitor({ discord: { discordId: ADMIN } });
    vi.mocked(getGuildAdministrator).mockResolvedValueOnce(null);
    expect(await sentTo(request, 'clan-clash')).toBe(LOGIN);

    vi.mocked(getBingoGuildId).mockResolvedValueOnce('home');
    expect(await sentTo(request, 'clan-clash')).toBe(LOGIN);

    vi.mocked(getBingoGuildId).mockResolvedValueOnce(null);
    expect(await sentTo(request, 'clan-clash')).toBe(LOGIN);
    expect(getGuildAdministrator).toHaveBeenCalledTimes(1);
  });

  it('refuses when Discord or the events service cannot be asked, and says so in the log', async () => {
    const request = await visitor({ discord: { discordId: ADMIN } });
    vi.mocked(getGuildAdministrator).mockRejectedValueOnce(new Error('down'));
    expect(await sentTo(request, 'clan-clash')).toBe(LOGIN);
    vi.mocked(getBingoGuildId).mockRejectedValueOnce(new Error('down'));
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
    expect(getGuildAdministrator).not.toHaveBeenCalled();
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
    expect(getGuildAdministrator).not.toHaveBeenCalled();
  });
});
