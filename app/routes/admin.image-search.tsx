import { LoaderFunctionArgs } from 'react-router';
import { requireBingoAdmin } from '~/services/auth.server';
import { searchItems } from '~/services/osrs-wiki-prices-service.server';
import { ITileImageOption, searchBossImages } from '~/utils/tile-image-catalog';

const MAX_RESULTS = 12;

/**
 * Resource route backing the tile builder's image picker: bosses/activities
 * from the curated catalog first, then items from the wiki mapping. For staff,
 * and for whoever may manage the bingo named in `bingo` — data requests skip the
 * /admin layout gate, so the check lives here too.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const { searchParams } = new URL(request.url);
  await requireBingoAdmin(request, searchParams.get('bingo') ?? undefined);
  const query = searchParams.get('q')?.trim() ?? '';
  if (query.length < 2) {
    return { results: [] as ITileImageOption[] };
  }

  const bosses = searchBossImages(query, MAX_RESULTS);
  const items = await searchItems(query, MAX_RESULTS - bosses.length).catch(
    () => [],
  );
  return {
    results: [
      ...bosses,
      ...items.map(item => ({ label: item.name, imageUrl: item.icon })),
    ].slice(0, MAX_RESULTS),
  };
}
