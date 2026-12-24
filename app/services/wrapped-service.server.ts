import { isbot } from 'isbot';
import { getWrappedYear, type IWrappedYear } from '~/data/wrapped';
import { getSessionUser } from '~/services/auth.server';
import { createLogger } from '~/utils/logger.server';

const log = createLogger('wrapped');

/**
 * The compiled year a visitor asked for, if they may see it: a published year is anyone's, a
 * hidden one is staff's to look over first. Anything else is a 404, a hidden year included.
 */
export const requireWrappedYear = async (
  request: Request,
  yearParam: string | undefined,
): Promise<IWrappedYear> => {
  // Four digits and nothing else, so a year has one address
  const wrappedYear = /^\d{4}$/.test(yearParam ?? '')
    ? await getWrappedYear(Number(yearParam))
    : null;
  const visible =
    wrappedYear?.published || (await getSessionUser(request))?.isStaff;
  if (!wrappedYear || !visible) {
    throw new Response('Not found', { status: 404 });
  }
  return wrappedYear;
};

/**
 * Who may keep a share card, and for how long. A card is behind the gate, so only the browser
 * that asked may keep one (`private`): a cache in front of the site (Cloudflare) answers
 * without the gate, and would go on serving a card after its year was hidden or its member had
 * left. `current` is a card asked for by the compile it came from (`?v=`), which never changes.
 */
export const wrappedCardCaching = (published: boolean, current: boolean) =>
  !published
    ? 'private, no-store'
    : current
      ? 'private, max-age=31536000, immutable'
      : 'no-cache';

/**
 * One line for each member page served, which the ops dashboard counts: whose page it was, and
 * whether a bot asked (a chat app building a link preview, a crawler). Nothing about the visitor.
 */
export const logWrappedView = (
  request: Request,
  page: { year: number; member: string; nickname: string },
) =>
  log.info(
    { kind: 'wrapped', ...page, bot: isbot(request.headers.get('user-agent')) },
    'Wrapped page viewed',
  );
