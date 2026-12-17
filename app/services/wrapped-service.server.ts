import { getWrappedYear, type IWrappedYear } from '~/data/wrapped';
import { getSessionUser } from '~/services/auth.server';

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
