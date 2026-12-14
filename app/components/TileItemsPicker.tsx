import { useMemo, useState } from 'react';
import { Box, Flex, Text } from '@radix-ui/themes';
import { Button } from '~/components/button';
import { Input } from '~/components/input';
import type { IBingoTileItem } from '~/utils/bingo-board';
import {
  addItems,
  findItem,
  IDropSource,
  searchDropSources,
  searchItems,
  sourceItems,
} from '~/utils/bingo-drop-sources';

interface ITileItemsPickerProps {
  /** The tile's item list so far */
  items: IBingoTileItem[];
  onChange: (items: IBingoTileItem[]) => void;
  /** Collection log pages to add drops from; empty when the list could not be read */
  sources: IDropSource[];
}

interface ISuggestion {
  key: string;
  label: string;
  hint: string;
  /** What picking it adds to the list */
  adds: IBingoTileItem[];
}

const MAX_SOURCES = 6;
const MAX_ITEMS = 8;

/**
 * The drops that count for a bingo tile. Typing finds a collection log page
 * (a boss, a raid...) whose drops are all added at once, or a single item;
 * each one in the list can then be removed. An item from the collection log
 * carries the game's item id. Anything else typed can be added as it stands,
 * with no id, for a tile about something the collection log does not track.
 */
export function TileItemsPicker({
  items,
  onChange,
  sources,
}: ITileItemsPickerProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const known = useMemo(() => sourceItems(sources), [sources]);

  const typed = query.trim();
  const suggestions: ISuggestion[] =
    typed.length < 2
      ? []
      : [
          ...searchDropSources(sources, typed, MAX_SOURCES).map(source => ({
            key: `source:${source.group}:${source.name}`,
            label: source.name,
            hint: `${source.group} · ${source.items.length} drops`,
            adds: source.items,
          })),
          ...searchItems(known, typed, MAX_ITEMS).map(item => ({
            key: `item:${item.name}`,
            label: item.name,
            hint: 'one item',
            adds: [item],
          })),
          // A name the collection log has is only ever added with its id
          ...(findItem(known, typed)
            ? []
            : [
                {
                  key: 'typed',
                  label: `Add "${typed}"`,
                  hint: 'as typed, no item id',
                  adds: [{ name: typed }],
                },
              ]),
        ];

  const pick = (suggestion: ISuggestion) => {
    onChange(addItems(items, suggestion.adds));
    setQuery('');
    setActiveIndex(0);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(i => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && suggestions.length) {
      // Swallow the submit only while choosing a suggestion
      e.preventDefault();
      pick(suggestions[Math.min(activeIndex, suggestions.length - 1)]);
    } else if (e.key === 'Escape' && typed) {
      e.preventDefault();
      setQuery('');
    }
  };

  return (
    <Box mt="4">
      <Flex align="baseline" gap="3" wrap="wrap">
        <Text as="p" size="4" className="text-osrs-orange">
          {items.length
            ? `Items that count · ${items.length}`
            : 'Items that count'}
        </Text>
        {items.length > 0 && (
          <Button variant="danger" type="button" onClick={() => onChange([])}>
            Remove all
          </Button>
        )}
      </Flex>
      <Text as="p" size="3" className="text-gray-500">
        {items.length
          ? 'Players pick the item from this list and nothing else is taken.'
          : 'With no list, players type what dropped. Add a list to make them pick from it.'}
      </Text>
      <div className="relative mt-2 max-w-xl">
        <Input
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => setQuery('')}
          placeholder="Add a boss's drops, or one item…"
          aria-label="Add items that count"
          className="text-lg"
          autoComplete="off"
          role="combobox"
          aria-expanded={suggestions.length > 0}
          aria-autocomplete="list"
        />
        {suggestions.length > 0 && (
          <ul
            role="listbox"
            className="absolute z-10 mt-1 max-h-72 w-full overflow-y-auto border border-gray-700 bg-[#111113]"
          >
            {suggestions.map((suggestion, index) => (
              <li
                key={suggestion.key}
                role="option"
                aria-selected={index === activeIndex}
              >
                <button
                  type="button"
                  // mousedown fires before the input's blur, so the pick lands
                  onMouseDown={e => {
                    e.preventDefault();
                    pick(suggestion);
                  }}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={`flex w-full cursor-pointer items-baseline justify-between gap-3 px-2 py-1.5 text-left text-lg ${
                    index === activeIndex
                      ? 'bg-sanguine-red/10 text-white'
                      : 'text-gray-200'
                  }`}
                >
                  {suggestion.label}
                  <span className="shrink-0 text-sm text-gray-500">
                    {suggestion.hint}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {items.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {items.map(item => (
            <span
              key={item.name}
              className="flex items-center gap-1.5 rounded-sm border border-gray-700 bg-gray-900 py-0.5 pl-2 pr-1"
            >
              <Text size="3" className="text-gray-100">
                {item.name}
              </Text>
              {!item.itemId && (
                <span
                  className="text-sm text-gray-500"
                  title="Typed by hand, so it has no item id"
                >
                  no id
                </span>
              )}
              <button
                type="button"
                onClick={() => onChange(items.filter(other => other !== item))}
                aria-label={`Remove ${item.name}`}
                className="cursor-pointer px-1 text-gray-500 hover:text-white"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </Box>
  );
}
