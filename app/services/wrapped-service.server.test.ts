import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getWrappedYear } from '~/data/wrapped';
import { getSessionUser } from '~/services/auth.server';
import {
  logWrappedView,
  requireWrappedYear,
  wrappedCardCaching,
} from './wrapped-service.server';

const info = vi.hoisted(() => vi.fn());

vi.mock('~/data/wrapped', () => ({ getWrappedYear: vi.fn() }));
vi.mock('~/services/auth.server', () => ({ getSessionUser: vi.fn() }));
vi.mock('~/utils/logger.server', () => ({
  createLogger: () => ({ info }),
}));

const request = new Request('https://sanguine-osrs.com/wrapped/2026');
const stored = (published: boolean) =>
  vi.mocked(getWrappedYear).mockResolvedValue({
    year: 2026,
    published,
  } as Awaited<ReturnType<typeof getWrappedYear>>);
const visitor = (isStaff?: boolean) =>
  vi
    .mocked(getSessionUser)
    .mockResolvedValue(
      (isStaff === undefined ? null : { isStaff }) as Awaited<
        ReturnType<typeof getSessionUser>
      >,
    );
const refusal = async (year: string | undefined) =>
  requireWrappedYear(request, year).then(
    () => undefined,
    (thrown: Response) => thrown.status,
  );

describe('requireWrappedYear', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    visitor();
  });

  it('gives anyone a published year', async () => {
    stored(true);
    await expect(requireWrappedYear(request, '2026')).resolves.toMatchObject({
      year: 2026,
    });
  });

  it('gives a hidden year to staff alone, and everyone else the answer for no year', async () => {
    stored(false);
    expect(await refusal('2026')).toBe(404);
    visitor(false);
    expect(await refusal('2026')).toBe(404);
    visitor(true);
    await expect(requireWrappedYear(request, '2026')).resolves.toBeDefined();
  });

  it('is a 404 for a year never compiled or not a year', async () => {
    vi.mocked(getWrappedYear).mockResolvedValue(null);
    expect(await refusal('2031')).toBe(404);
    expect(await refusal('abc')).toBe(404);
    expect(await refusal(undefined)).toBe(404);
  });

  it('takes a year written one way only', async () => {
    stored(true);
    expect(await refusal('2026.0')).toBe(404);
    expect(await refusal('0x7EA')).toBe(404);
    expect(getWrappedYear).not.toHaveBeenCalled();
  });
});

describe('logWrappedView', () => {
  const page = { year: 2026, member: '123456789012345678', nickname: 'Alice' };
  const asked = (userAgent: string) =>
    new Request('https://sanguine-osrs.com/wrapped/2026/123456789012345678', {
      headers: { 'user-agent': userAgent, 'fly-client-ip': '203.0.113.7' },
    });

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('logs whose page it was and nothing about the visitor', () => {
    logWrappedView(
      asked('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/162.0'),
      page,
    );
    expect(info).toHaveBeenCalledWith(
      { kind: 'wrapped', ...page, bot: false },
      'Wrapped page viewed',
    );
  });

  it('marks a chat app reading the page for a link preview', () => {
    logWrappedView(
      asked(
        'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
      ),
      page,
    );
    expect(info.mock.calls[0][0]).toMatchObject({ bot: true });
  });
});

describe('wrappedCardCaching', () => {
  it('lets nobody keep the card of a hidden year', () => {
    expect(wrappedCardCaching(false, true)).toBe('private, no-store');
    expect(wrappedCardCaching(false, false)).toBe('private, no-store');
  });

  it('lets a browser keep the current card of a published year for good', () => {
    expect(wrappedCardCaching(true, true)).toBe(
      'private, max-age=31536000, immutable',
    );
  });

  it('has a card from an earlier compile asked for again', () => {
    expect(wrappedCardCaching(true, false)).toBe('no-cache');
  });

  // A cache in front of the site answers without the gate
  it('never calls a card public', () => {
    const all = [true, false].flatMap(published =>
      [true, false].map(current => wrappedCardCaching(published, current)),
    );
    expect(all.filter(value => /public|s-maxage/.test(value))).toEqual([]);
  });
});
