import type { IBingoTileItem } from '~/utils/bingo-board';
import {
  CATEGORY_GROUP_LABELS,
  formatCategoryName,
  ITempleClogCategories,
} from '~/utils/collection-log';

/**
 * Where a bingo tile's item list comes from: the collection log, one source
 * per page (a boss, a raid, a minigame...) with the drops it tracks, each
 * under the game's item id, plus one for all bosses and one for all raids.
 * Clue pages are left out: bingos are PvM, and a clue drop can still be typed.
 * Staff pick a source in the board editor and remove what should not count.
 */
export interface IDropSource {
  /** What a tile's `itemSources` holds: "bosses/vorkath", or "bosses" for all */
  key: string;
  /** "Bosses", "Raids", ... */
  group: string;
  name: string;
  items: IBingoTileItem[];
}

// Bosses and raids first: they are what most tiles are about
const GROUP_ORDER: (keyof ITempleClogCategories)[] = [
  'bosses',
  'raids',
  'minigames',
  'other',
];

// The groups a tile can be about as a whole ("any boss drop")
const WHOLE_GROUPS: (keyof ITempleClogCategories)[] = ['bosses', 'raids'];

export const dropSources = (
  categories: ITempleClogCategories,
  itemNames: Record<string, string>,
): IDropSource[] => {
  const pages = GROUP_ORDER.flatMap(group =>
    Object.entries(categories[group] ?? {}).map(([key, ids]) => ({
      key: `${group}/${key}`,
      group: CATEGORY_GROUP_LABELS[group],
      name: formatCategoryName(key),
      items: ids.flatMap(id =>
        itemNames[id] ? [{ name: itemNames[id], itemId: id }] : [],
      ),
    })),
  ).filter(source => source.items.length > 0);
  const whole = WHOLE_GROUPS.map(group => ({
    key: group,
    group: CATEGORY_GROUP_LABELS[group],
    name: `All ${CATEGORY_GROUP_LABELS[group].toLowerCase()}`,
    items: sourceItems(pages.filter(page => page.key.startsWith(`${group}/`))),
  })).filter(source => source.items.length > 0);
  return [...whole, ...pages];
};

const has = (text: string, typed: string) => text.toLowerCase().includes(typed);
const startsFirst =
  (typed: string) =>
  (a: string, b: string): number =>
    Number(!a.toLowerCase().startsWith(typed)) -
      Number(!b.toLowerCase().startsWith(typed)) || a.localeCompare(b);

/** Sources whose name matches what was typed, names starting with it first. */
export const searchDropSources = (
  sources: IDropSource[],
  typed: string,
  limit: number,
): IDropSource[] => {
  const text = typed.trim().toLowerCase();
  if (!text) return [];
  const byName = startsFirst(text);
  return sources
    .filter(source => has(source.name, text))
    .sort((a, b) => byName(a.name, b.name))
    .slice(0, limit);
};

/** Names from `items` matching what was typed, ones starting with it first. */
export const matchItems = (items: string[], typed: string): string[] => {
  const text = typed.trim().toLowerCase();
  return [...new Set(items)]
    .filter(item => has(item, text))
    .sort(startsFirst(text));
};

const nameKey = (item: IBingoTileItem) => item.name.toLowerCase();

/** `added` joined onto `items`: one entry per name, the first one given. */
export const addItems = (
  items: IBingoTileItem[],
  added: IBingoTileItem[],
): IBingoTileItem[] => {
  const all = [...items, ...added]
    .map(item => ({ ...item, name: item.name.trim() }))
    .filter(item => item.name);
  const first = new Map([...all].reverse().map(item => [nameKey(item), item]));
  return all.filter(item => first.get(nameKey(item)) === item);
};

/** Every item the sources hold, once per name. */
export const sourceItems = (sources: IDropSource[]): IBingoTileItem[] =>
  addItems(
    [],
    sources.flatMap(source => source.items),
  );

/**
 * What counts on an "all drops except" tile: every drop of the sources with
 * those keys, less the excluded ones.
 */
export const itemsExcept = (
  sources: IDropSource[],
  keys: string[],
  excluded: IBingoTileItem[],
): IBingoTileItem[] => {
  const out = new Set(excluded.map(nameKey));
  return sourceItems(
    sources.filter(source => keys.includes(source.key)),
  ).filter(item => !out.has(nameKey(item)));
};

/** Items whose name matches what was typed, ones starting with it first. */
export const searchItems = (
  items: IBingoTileItem[],
  typed: string,
  limit: number,
): IBingoTileItem[] => {
  const byName = new Map(items.map(item => [item.name, item]));
  return matchItems([...byName.keys()], typed)
    .slice(0, limit)
    .flatMap(name => byName.get(name) ?? []);
};

/** The item of that exact name, whatever its case. */
export const findItem = (
  items: IBingoTileItem[],
  name: string,
): IBingoTileItem | undefined =>
  items.find(item => nameKey(item) === name.trim().toLowerCase());
