import { useMemo, useState } from 'react';
import { Box, Flex, Select, Text } from '@radix-ui/themes';
import { Button } from '~/components/button';
import { Input } from '~/components/input';
import type { IBingoTileInput, IBingoTileItem } from '~/utils/bingo-board';
import {
  addItems,
  findItem,
  IDropSource,
  itemsExcept,
  searchDropSources,
  searchItems,
  sourceItems,
} from '~/utils/bingo-drop-sources';

/** The parts of a tile that say which drops count */
type TileItemList = Pick<
  IBingoTileInput,
  'items' | 'itemSources' | 'excludedItems'
>;

interface ITileItemsPickerProps {
  list: TileItemList;
  onChange: (list: TileItemList) => void;
  /** Collection log pages to add drops from; empty when the list could not be read */
  sources: IDropSource[];
}

interface ISuggestion<T> {
  key: string;
  label: string;
  hint: string;
  value: T;
}

const MAX_SOURCES = 6;
const MAX_ITEMS = 8;
// An exception is picked from everything that counts, so that list opens whole
const MAX_EXCEPTIONS = 100;

/** A text box whose suggestions are picked with the mouse or the arrow keys. */
function SuggestInput<T>({
  label,
  placeholder,
  suggest,
  onPick,
  listAll = false,
  disabled = false,
}: {
  label: string;
  placeholder: string;
  suggest: (typed: string) => ISuggestion<T>[];
  onPick: (value: T) => void;
  /** Offer everything on focus, before anything is typed */
  listAll?: boolean;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const typed = query.trim();
  const suggestions =
    focused && (listAll || typed.length >= 2) ? suggest(typed) : [];

  const pick = (suggestion: ISuggestion<T>) => {
    onPick(suggestion.value);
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
    <div className="relative mt-2 max-w-xl">
      <Input
        value={query}
        onChange={e => {
          setQuery(e.target.value);
          setActiveIndex(0);
        }}
        onKeyDown={onKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setQuery('');
        }}
        placeholder={placeholder}
        aria-label={label}
        className="text-lg"
        autoComplete="off"
        role="combobox"
        aria-expanded={suggestions.length > 0}
        aria-autocomplete="list"
        disabled={disabled}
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
  );
}

function Chip({
  label,
  note,
  noteTitle,
  onRemove,
  disabled = false,
}: {
  label: string;
  note?: string;
  noteTitle?: string;
  onRemove: () => void;
  disabled?: boolean;
}) {
  return (
    <span className="flex items-center gap-1.5 rounded-sm border border-gray-700 bg-gray-900 py-0.5 pl-2 pr-1">
      <Text size="3" className="text-gray-100">
        {label}
      </Text>
      {note && (
        <span className="text-sm text-gray-500" title={noteTitle}>
          {note}
        </span>
      )}
      <button
        type="button"
        onClick={onRemove}
        disabled={disabled}
        aria-label={`Remove ${label}`}
        className="cursor-pointer px-1 text-gray-500 hover:text-white disabled:cursor-not-allowed disabled:hover:text-gray-500"
      >
        ×
      </button>
    </span>
  );
}

const sourceHint = (source: IDropSource) =>
  `${source.group} · ${source.items.length} drops`;

/**
 * The drops that count for a bingo tile, built one of two ways. "Only these":
 * typing finds a collection log page (a boss, a raid...) whose drops are all
 * added at once, or a single item, and each one can then be removed; anything
 * else typed can be added as it stands, with no item id. "All drops except":
 * the tile takes every drop of the pages chosen, apart from the exceptions
 * listed. Either way the tile's `items` holds what counts.
 */
export function TileItemsPicker({
  list,
  onChange,
  sources,
}: ITileItemsPickerProps) {
  const items = list.items ?? [];
  const keys = list.itemSources ?? [];
  const excluded = list.excludedItems ?? [];
  const [except, setExcept] = useState(keys.length > 0);
  const known = useMemo(() => sourceItems(sources), [sources]);
  // Without the collection log there is nothing to work an "except" list out from
  const frozen = except && sources.length === 0;

  const setOnly = (next: IBingoTileItem[]) =>
    onChange({ items: next, itemSources: undefined, excludedItems: undefined });

  const setExceptList = (
    nextKeys: string[],
    nextExcluded: IBingoTileItem[],
  ) => {
    const all = itemsExcept(sources, nextKeys, []);
    // An exception does not outlive the page it came from
    const kept = nextExcluded.filter(item => findItem(all, item.name));
    onChange({
      items: itemsExcept(sources, nextKeys, kept),
      itemSources: nextKeys,
      excludedItems: kept,
    });
  };

  const changeMode = (mode: string) => {
    setExcept(mode === 'except');
    // What counts carries over to "only these"; an "except" list starts empty
    if (mode === 'except') {
      setExceptList([], []);
    } else {
      setOnly(items);
    }
  };

  return (
    <Box mt="4">
      <Flex align="center" gap="3" wrap="wrap">
        <Text as="p" size="4" className="text-osrs-orange">
          {items.length
            ? `Items that count · ${items.length}`
            : 'Items that count'}
        </Text>
        <Select.Root
          value={except ? 'except' : 'only'}
          onValueChange={changeMode}
          disabled={frozen}
        >
          <Select.Trigger aria-label="How the list is built" />
          <Select.Content>
            <Select.Item value="only">Only these</Select.Item>
            <Select.Item value="except">All drops except</Select.Item>
          </Select.Content>
        </Select.Root>
        {(items.length > 0 || keys.length > 0) && !frozen && (
          <Button
            variant="danger"
            type="button"
            onClick={() => (except ? setExceptList([], []) : setOnly([]))}
          >
            Remove all
          </Button>
        )}
      </Flex>
      {except ? (
        <>
          <Text as="p" size="3" className="text-gray-500">
            {frozen
              ? 'The collection log could not be read, so this list cannot be changed right now.'
              : 'Every drop of the bosses you add counts, apart from the exceptions. Players pick the item from what is left.'}
          </Text>
          <SuggestInput
            label="Add a boss whose drops count"
            placeholder="Add a boss, a raid, or all bosses…"
            disabled={frozen}
            suggest={typed =>
              searchDropSources(
                sources.filter(source => !keys.includes(source.key)),
                typed,
                MAX_SOURCES,
              ).map(source => ({
                key: source.key,
                label: source.name,
                hint: sourceHint(source),
                value: source.key,
              }))
            }
            onPick={key => setExceptList([...keys, key], excluded)}
          />
          {keys.length > 0 && (
            <>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {keys.map(key => {
                  const source = sources.find(other => other.key === key);
                  return (
                    <Chip
                      key={key}
                      label={source?.name ?? key}
                      note={source && `${source.items.length} drops`}
                      disabled={frozen}
                      onRemove={() =>
                        setExceptList(
                          keys.filter(other => other !== key),
                          excluded,
                        )
                      }
                    />
                  );
                })}
              </div>
              <Text as="p" size="3" mt="3" className="text-osrs-orange">
                {excluded.length ? `Except · ${excluded.length}` : 'Except'}
              </Text>
              <SuggestInput
                label="Add a drop that does not count"
                placeholder="A drop that does not count…"
                listAll
                disabled={frozen}
                suggest={typed =>
                  searchItems(items, typed, MAX_EXCEPTIONS).map(item => ({
                    key: item.name,
                    label: item.name,
                    hint: 'does not count',
                    value: item,
                  }))
                }
                onPick={item => setExceptList(keys, [...excluded, item])}
              />
              {excluded.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {excluded.map(item => (
                    <Chip
                      key={item.name}
                      label={item.name}
                      disabled={frozen}
                      onRemove={() =>
                        setExceptList(
                          keys,
                          excluded.filter(other => other !== item),
                        )
                      }
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <Text as="p" size="3" className="text-gray-500">
            {items.length
              ? 'Players pick the item from this list and nothing else is taken.'
              : 'With no list, players type what dropped. Add a list to make them pick from it.'}
          </Text>
          <SuggestInput<IBingoTileItem[]>
            label="Add items that count"
            placeholder="Add a boss's drops, or one item…"
            suggest={typed => [
              ...searchDropSources(sources, typed, MAX_SOURCES).map(source => ({
                key: `source:${source.key}`,
                label: source.name,
                hint: sourceHint(source),
                value: source.items,
              })),
              ...searchItems(known, typed, MAX_ITEMS).map(item => ({
                key: `item:${item.name}`,
                label: item.name,
                hint: 'one item',
                value: [item],
              })),
              // A name the collection log has is only ever added with its id
              ...(findItem(known, typed)
                ? []
                : [
                    {
                      key: 'typed',
                      label: `Add "${typed}"`,
                      hint: 'as typed, no item id',
                      value: [{ name: typed }],
                    },
                  ]),
            ]}
            onPick={added => setOnly(addItems(items, added))}
          />
          {items.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {items.map(item => (
                <Chip
                  key={item.name}
                  label={item.name}
                  note={item.itemId ? undefined : 'no id'}
                  noteTitle="Typed by hand, so it has no item id"
                  onRemove={() =>
                    setOnly(items.filter(other => other !== item))
                  }
                />
              ))}
            </div>
          )}
        </>
      )}
    </Box>
  );
}
