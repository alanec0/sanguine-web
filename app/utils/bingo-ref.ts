/**
 * How a bingo is addressed. Sanguine's own bingo is the one at /bingo, which the
 * events API calls "current"; any other (another clan event, or a past bingo) goes
 * by its slug, on the API and in our URLs alike.
 */
export const HOME_BINGO_REF = 'current';

export const bingoRef = (slug: string | undefined): string =>
  slug ?? HOME_BINGO_REF;

/** /bingo or /bingo/<slug>, with an optional sub-page: `bingoPath(slug, 'stats')`. */
export const bingoPath = (slug?: string, page?: string): string =>
  ['/bingo', slug, page].filter(Boolean).join('/');

export const adminBingoPath = (slug?: string): string =>
  ['/admin/bingo', slug].filter(Boolean).join('/');

const SLUG = '[a-z0-9-]{1,100}';
const BINGO_PAGE = new RegExp(`^/bingo(/${SLUG})?$`);
const ADMIN_BINGO_PAGE = new RegExp(`^/admin/bingo/(${SLUG})$`);

/** The slug of the bingo an admin address manages; null for any other address. */
export const adminBingoSlug = (path: string): string | null =>
  ADMIN_BINGO_PAGE.exec(path)?.[1] ?? null;

/**
 * Where a sign-in goes back to: a bingo page of ours, or one bingo's admin
 * page, and nothing else, whatever the form claimed.
 */
export const bingoReturnPath = (raw: unknown): string | null =>
  typeof raw === 'string' && (BINGO_PAGE.test(raw) || adminBingoSlug(raw))
    ? raw
    : null;
