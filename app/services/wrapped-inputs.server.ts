import { getApiTokenHolderIds } from '~/data/api-tokens';
import { getBounties } from '~/data/bounties';
import { getAllPersonalBests } from '~/data/personal-bests';
import { getAuditDataForDateRange } from '~/data/points-audit';
import { getRaidCompletionsWithAwardsSince } from '~/data/raid-completions';
import { getSpinLogSince } from '~/data/slayer';
import { fetchOSRSItem } from '~/services/osrs-wiki-prices-service.server';
import { getRsnOwners } from '~/services/member-lookup.server';
import {
  loadCollectionLogs,
  loadCompetitions,
  loadGuests,
  loadMemberGains,
  loadPets,
  loadRoleChanges,
  loadRoles,
  loadTeamEvents,
  type IUpstreamAsks,
} from '~/services/wrapped-upstream.server';
import type { OSRSItem } from '~/utils/osrs-item';
import type { IWrappedInputs, IWrappedWindow } from '~/utils/wrapped.server';

/**
 * Everything `buildWrapped` reads, as it stands at `now`: the roster, the bot's rows since the
 * window opened, each dropped item at today's price, and what Wise Old Man and TempleOSRS
 * hold for the year (`upstream` says what may be asked of them; see `wrapped-upstream`). Read
 * by the compile script only (and, under MOCK_MODE, by the mock Wrapped, over the fixtures);
 * never on a page view.
 */
export const loadWrappedInputs = async (
  window: IWrappedWindow,
  now: string,
  upstream: IUpstreamAsks = { refresh: false },
): Promise<IWrappedInputs> => {
  const owners = await getRsnOwners();
  const [
    audits,
    raids,
    spins,
    bounties,
    personalBests,
    gains,
    collectionLogs,
    competitions,
    teamEvents,
    pluginUsers,
    roleChanges,
    roles,
    guests,
  ] = await Promise.all([
    getAuditDataForDateRange(window.from, now),
    getRaidCompletionsWithAwardsSince(window.from),
    getSpinLogSince(window.from),
    getBounties(),
    getAllPersonalBests(),
    loadMemberGains(window, now, upstream.refresh, owners),
    loadCollectionLogs(window, now, upstream, owners),
    loadCompetitions(window, now, upstream, owners),
    loadTeamEvents(window),
    getApiTokenHolderIds(),
    loadRoleChanges(window, now, upstream.refresh, owners),
    loadRoles(window, now, upstream.refresh, owners),
    loadGuests(window, now, upstream.refresh),
  ]);
  // After the collection logs: both read the item names, and the first to ask keeps them
  const pets = await loadPets(window, now, upstream.refresh);
  const itemIds = [
    ...new Set(audits.flatMap(a => (a.itemId === null ? [] : [a.itemId]))),
  ];
  const items = (await Promise.all(itemIds.map(fetchOSRSItem))).filter(
    (item): item is OSRSItem => item !== null,
  );
  // The wiki read answers null on any failure (untradeables are named without it): a year
  // with no coins is not one to store
  if (items.length < itemIds.length && !items.some(item => item.price)) {
    throw new Error('The wiki priced none of the dropped items: try again');
  }
  return {
    window,
    members: owners.roster,
    audits,
    items: new Map(items.map(item => [item.id, item])),
    raids,
    spins,
    bounties,
    personalBests,
    gains,
    collectionLogs,
    competitions,
    teamEvents,
    pluginUsers,
    roleChanges,
    pets,
    roles,
    guests,
  };
};
