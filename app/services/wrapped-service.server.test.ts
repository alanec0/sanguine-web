import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getWrappedYear } from '~/data/wrapped';
import { getSessionUser } from '~/services/auth.server';
import { requireWrappedYear } from './wrapped-service.server';

vi.mock('~/data/wrapped', () => ({ getWrappedYear: vi.fn() }));
vi.mock('~/services/auth.server', () => ({ getSessionUser: vi.fn() }));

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
