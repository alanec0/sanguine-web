import type { IBingoTileItem } from '~/utils/bingo-board';
import {
  CATEGORY_GROUP_LABELS,
  formatCategoryName,
  ITempleClogCategories,
} from '~/utils/collection-log';

/**
 * Where a bingo tile's item list comes from: the collection log, one source
 * per page (a boss, a raid, a clue tier...) with the drops it tracks, each
 * under the game's item id. Staff pick a source in the board editor and remove
 * what should not count.
 */
export interface IDropSource {
  /** "Bosses", "Raids", ... */
  group: string;
  name: string;
  items: IBingoTileItem[];
}

// Bosses and raids first: they are what most tiles are about
const GROUP_ORDER: (keyof ITempleClogCategories)[] = [
  'bosses',
  'raids',
  'clues',
  'minigames',
  'other',
];

export const dropSources = (
  categories: ITempleClogCategories,
  itemNames: Record<string, string>,
): IDropSource[] =>
  GROUP_ORDER.flatMap(group =>
    Object.entries(categories[group] ?? {}).map(([key, ids]) => ({
      group: CATEGORY_GROUP_LABELS[group],
      name: formatCategoryName(key),
      items: ids.flatMap(id =>
        itemNames[id] ? [{ name: itemNames[id], itemId: id }] : [],
      ),
    })),
  ).filter(source => source.items.length > 0);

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
