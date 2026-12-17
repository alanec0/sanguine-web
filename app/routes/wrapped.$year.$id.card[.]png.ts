import type { LoaderFunctionArgs } from 'react-router';
import { getWrappedCard } from '~/data/wrapped';
import { getNicknameMapByDiscordIds } from '~/services/sanguine-service.server';
import { requireWrappedYear } from '~/services/wrapped-service.server';

/**
 * A member's share card, the picture a chat app shows under a link to their Wrapped. Behind
 * the same gate as the page. `?v=` is the compile it came from: asked for by the current one,
 * it may be kept for good. A hidden year's card is kept by nobody.
 */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const { year, generatedAt, published } = await requireWrappedYear(
    request,
    params.year,
  );
  const discordId = params.id ?? '';
  const [card, nameOf] = await Promise.all([
    getWrappedCard(year, discordId),
    getNicknameMapByDiscordIds([discordId]),
  ]);
  // As the page: a member who has left keeps a stored year that is no longer shown
  if (!card || !nameOf[discordId]) {
    return new Response(null, { status: 404 });
  }
  const current = new URL(request.url).searchParams.get('v') === generatedAt;
  return new Response(card, {
    headers: {
      'Content-Type': 'image/png',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': !published
        ? 'private, no-store'
        : current
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
    },
  });
}
