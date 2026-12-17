import { redirect, type LoaderFunctionArgs } from 'react-router';
import { getWrappedYears } from '~/data/wrapped';
import { getSessionUser } from '~/services/auth.server';

// /wrapped is the newest year the visitor may see: the newest published one, or for staff the
// newest compiled.
export async function loader({ request }: LoaderFunctionArgs) {
  const [years, user] = await Promise.all([
    getWrappedYears(),
    getSessionUser(request),
  ]);
  const [newest] = years
    .filter(({ published }) => published || user?.isStaff)
    .map(({ year }) => year)
    .sort((a, b) => b - a);
  if (newest === undefined) {
    throw new Response('Not found', { status: 404 });
  }
  return redirect(`/wrapped/${newest}`);
}

export { WrappedNotFound as ErrorBoundary } from '~/components/wrapped/NotFound';
