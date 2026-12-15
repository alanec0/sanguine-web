import type { LoaderFunctionArgs } from 'react-router';
import { getBingoTeamIcon } from '~/services/bingo-service.server';

/**
 * A bingo team's picture, passed on from the events service so a browser only
 * ever talks to this site. `?v=` is the picture's version: asked for by the
 * version it has, it may be kept for good.
 */
export async function loader({ params, request }: LoaderFunctionArgs) {
  const teamId = params.teamId ?? '';
  // Letters and digits only go into the events service's address; whether it is
  // a team is that service's call
  const icon = /^[0-9a-z]+$/i.test(teamId)
    ? await getBingoTeamIcon(teamId).catch(() => null)
    : null;
  if (!icon) {
    return new Response(null, { status: 404 });
  }
  const current = new URL(request.url).searchParams.get('v') === icon.version;
  return new Response(icon.data, {
    headers: {
      'Content-Type': icon.contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': current
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    },
  });
}
