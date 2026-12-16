import { MetaFunction, useLoaderData } from 'react-router';

import { Box, Container, Flex, Select, Text } from '@radix-ui/themes';
import { MouseEvent, useMemo, useState } from 'react';
import { getAllPersonalBests, type IPersonalBest } from '~/data/personal-bests';
import { getNicknameMapByDiscordIds } from '~/services/sanguine-service.server';
import {
  buildCategoryLeaderboards,
  collectParticipantDiscordIds,
  formatCategoryLabel,
  formatScaleLabel,
  heldByCurrentMembers,
  ICategoryLeaderboard,
  searchPbBoards,
} from '~/utils/personal-bests';
import { buildBossImageMap } from '~/utils/pb-boss-image.server';
import { PbTeam, PbTime, rankBadge } from '~/components/PbTeam';
import { PageHeader } from '~/components/PageHeader';
import { StickyToolbar, SearchInput } from '~/components/StickyToolbar';
import { SortableHeaderButton } from '~/components/SortableHeaderButton';
import { EmptyState } from '~/components/EmptyState';
import { LocalDate } from '~/components/LocalDate';
import { useSelectGhostClickGuard } from '~/utils/use-select-ghost-click';
import { pageMeta } from '~/utils/seo';

export const meta: MetaFunction = ({ location }) =>
  pageMeta({
    title: 'Personal Bests',
    description:
      "The clan's boss and raid personal bests: fastest times and deepest delves.",
    pathname: location.pathname,
  });

export async function loader() {
  const allPersonalBests = await getAllPersonalBests();

  // Only current members have a name here, which is what decides who is still in the clan.
  const nameByDiscordId = await getNicknameMapByDiscordIds(
    collectParticipantDiscordIds(allPersonalBests),
  );

  // Every team's best in every category, best first. A record is off the boards once anyone who
  // set it has left the clan, so only current members are ever listed.
  const boards = buildCategoryLeaderboards(
    heldByCurrentMembers(
      allPersonalBests,
      discordId => nameByDiscordId[discordId] != null,
    ),
  );

  const bossImageByName = buildBossImageMap(
    boards.map(board => board.bossName),
  );

  const entries = boards.flatMap(board => board.entries);
  const summary = {
    times: entries.length,
    bosses: new Set(boards.map(board => board.bossName)).size,
    members: collectParticipantDiscordIds(entries).length,
  };

  return { boards, nameByDiscordId, bossImageByName, summary };
}

type SizeFilter = 'all' | 'solo' | 'group';

const SIZE_FILTERS: {
  key: SizeFilter;
  label: string;
  test: (board: ICategoryLeaderboard) => boolean;
}[] = [
  { key: 'all', label: 'All boards', test: () => true },
  { key: 'solo', label: 'Solo', test: board => board.scale === 1 },
  { key: 'group', label: 'Group', test: board => board.scale > 1 },
];

type SortField = 'boss' | 'set' | 'times';

interface ISort {
  field: SortField;
  direction: 'asc' | 'desc';
}

// Boards arrive alphabetical by boss (then invocation and team size), which is the default order.
const DEFAULT_SORT: ISort = { field: 'boss', direction: 'asc' };

const setAt = (board: ICategoryLeaderboard) =>
  Date.parse(board.entries[0].createdAt) || 0;

const SORT_COMPARATORS: Record<
  SortField,
  (a: ICategoryLeaderboard, b: ICategoryLeaderboard) => number
> = {
  boss: (a, b) => a.bossName.localeCompare(b.bossName),
  set: (a, b) => setAt(a) - setAt(b),
  times: (a, b) => a.entries.length - b.entries.length,
};

// One grid for the header, every record row and every board entry under it, so a board's times
// sit under "Record" and its teams under "Held by". On a phone: boss, record, count, with the
// record's size and holders on a line of their own beneath.
const rowGridClass =
  'grid grid-cols-[minmax(0,1fr)_5.25rem_2.75rem] items-center gap-x-3 px-2 md:grid-cols-[minmax(0,1.2fr)_7rem_minmax(0,1fr)_5.75rem_6rem_3rem] md:px-3';

const DATE_FORMAT = 'D MMM YYYY';

// A member's name inside a clickable row opens their profile; it must not also unfold the row.
const keepClickFromRow = (event: MouseEvent) => event.stopPropagation();

interface IBoardEntryRowProps {
  entry: IPersonalBest;
  rank: number;
  // Set by a member the search named.
  highlighted: boolean;
  nameByDiscordId: Record<string, string>;
}

// One team's best on an unfolded board.
function BoardEntryRow({
  entry,
  rank,
  highlighted,
  nameByDiscordId,
}: IBoardEntryRowProps) {
  return (
    <div
      className={`${rowGridClass} py-1.5 ${
        highlighted ? 'bg-sanguine-red/10' : ''
      }`}
    >
      <div className="hidden md:block" />
      {/* On a phone the rank sits under the boss icon with the team beside it; from md up the
          two fall into the Size and Held by columns. */}
      <div className="flex min-w-0 items-baseline gap-3 md:contents">
        <Text
          as="div"
          size="2"
          className="w-7 shrink-0 text-center text-white md:w-auto md:text-left"
        >
          {rankBadge(rank)}
        </Text>
        <Box className="min-w-0">
          <PbTeam
            participantDiscordIds={entry.participantDiscordIds}
            participantAltNames={entry.participantAltNames}
            nameByDiscordId={nameByDiscordId}
          />
        </Box>
      </div>
      <Text
        as="div"
        size="2"
        className="whitespace-nowrap text-right text-osrs-gold"
      >
        <PbTime
          timeDisplay={entry.timeDisplay}
          isPreciseTime={entry.isPreciseTime}
        />
      </Text>
      <Text
        as="div"
        size="2"
        className="hidden whitespace-nowrap text-gray-400 md:block"
      >
        <LocalDate date={entry.createdAt} format={DATE_FORMAT} />
      </Text>
      <Text as="div" size="2" className="text-right">
        {entry.proofMessageUrl && (
          <a
            href={entry.proofMessageUrl}
            target="_blank"
            rel="noreferrer"
            className="text-gray-400 transition-colors hover:text-sanguine-bright"
          >
            Proof
          </a>
        )}
      </Text>
    </div>
  );
}

interface IBoardRowProps {
  board: ICategoryLeaderboard;
  imageSrc: string | undefined;
  open: boolean;
  onToggle: () => void;
  memberHitIds: string[];
  nameByDiscordId: Record<string, string>;
}

// One category: its record on a row that unfolds to every team's best. While a search names a
// member, their entries show under the row even when it is folded.
function BoardRow({
  board,
  imageSrc,
  open,
  onToggle,
  memberHitIds,
  nameByDiscordId,
}: IBoardRowProps) {
  const [record] = board.entries;
  const sizeLabel = formatScaleLabel(board.scale, board.raidLevel);
  const label = formatCategoryLabel(
    board.bossName,
    board.scale,
    board.raidLevel,
  );
  const panelId = `board-${board.categoryKey}`;
  const ranked = board.entries.map((entry, index) => ({
    entry,
    rank: index + 1,
    highlighted: memberHitIds.includes(entry.id),
  }));
  const shown = open ? ranked : ranked.filter(row => row.highlighted);

  return (
    <div className="even:bg-sanguine-red/[0.05]">
      {/* The row is a pointer convenience; the button at its end is the control itself. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div
        onClick={onToggle}
        className={`${rowGridClass} cursor-pointer py-2 hover:bg-sanguine-red/[0.09]`}
      >
        <Flex align="center" gap="3" className="min-w-0">
          <Box className="flex h-7 w-7 shrink-0 items-center justify-center">
            {imageSrc && (
              <img
                src={imageSrc}
                alt=""
                loading="lazy"
                className="max-h-7 max-w-7 object-contain"
              />
            )}
          </Box>
          <Text as="div" className="min-w-0 leading-tight text-gray-100">
            {board.bossName}
          </Text>
        </Flex>
        <Text as="div" size="2" className="hidden text-gray-400 md:block">
          {sizeLabel}
        </Text>
        <Box className="hidden min-w-0 md:block">
          <PbTeam
            participantDiscordIds={record.participantDiscordIds}
            participantAltNames={record.participantAltNames}
            nameByDiscordId={nameByDiscordId}
            onNameClick={keepClickFromRow}
          />
        </Box>
        <Text as="div" className="whitespace-nowrap text-right text-osrs-gold">
          <PbTime
            timeDisplay={record.timeDisplay}
            isPreciseTime={record.isPreciseTime}
          />
        </Text>
        <Text
          as="div"
          size="2"
          className="hidden whitespace-nowrap text-gray-400 md:block"
        >
          <LocalDate date={record.createdAt} format={DATE_FORMAT} />
        </Text>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={`${open ? 'Hide' : 'Show'} the ${label} board`}
          onClick={event => {
            event.stopPropagation();
            onToggle();
          }}
          className="whitespace-nowrap text-right text-sm text-gray-100"
        >
          <span aria-hidden className="mr-1 text-xs text-gray-500">
            {open ? '▼' : '▶'}
          </span>
          {board.entries.length}
        </button>
        {/* Phone only: under the boss name, the width of the row. */}
        <Text
          as="div"
          size="2"
          className="col-span-3 pl-10 text-gray-500 md:hidden"
        >
          {sizeLabel}
          {' · '}
          <PbTeam
            participantDiscordIds={record.participantDiscordIds}
            participantAltNames={record.participantAltNames}
            nameByDiscordId={nameByDiscordId}
            onNameClick={keepClickFromRow}
          />
        </Text>
      </div>
      <div id={panelId} className={shown.length > 0 ? 'pb-2' : undefined}>
        {shown.map(row => (
          <BoardEntryRow
            key={row.entry.id}
            entry={row.entry}
            rank={row.rank}
            highlighted={row.highlighted}
            nameByDiscordId={nameByDiscordId}
          />
        ))}
      </div>
    </div>
  );
}

export default function PersonalBests() {
  const { boards, nameByDiscordId, bossImageByName, summary } =
    useLoaderData<typeof loader>();

  const [query, setQuery] = useState('');
  const [sizeFilter, setSizeFilter] = useState<SizeFilter>('all');
  const [sort, setSort] = useState<ISort>(DEFAULT_SORT);
  // Boards the visitor has opened or closed by hand. One left alone is open only when it is the
  // single board a search came down to.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});

  // The size filter floats over clickable rows: guard against the Radix ghost click.
  const { onSelectOpenChange, isGhostClick } = useSelectGhostClickGuard();

  const results = useMemo(() => {
    const sizeTest =
      SIZE_FILTERS.find(option => option.key === sizeFilter)?.test ??
      (() => true);
    const found = searchPbBoards(
      boards.filter(sizeTest),
      query,
      nameByDiscordId,
    );
    const sign = sort.direction === 'asc' ? 1 : -1;
    // The sort is stable, so one boss's categories keep their order under any column.
    return [...found].sort(
      (a, b) => sign * SORT_COMPARATORS[sort.field](a.board, b.board),
    );
  }, [boards, nameByDiscordId, query, sizeFilter, sort]);

  const onSortColumn = (field: SortField) =>
    setSort(current =>
      current.field === field
        ? { field, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : // A name reads A to Z; dates and counts are wanted biggest first.
          { field, direction: field === 'boss' ? 'asc' : 'desc' },
    );

  const sortHeader = (
    field: SortField,
    label: string,
    align: 'left' | 'right',
    className = '',
  ) => (
    <SortableHeaderButton
      label={label}
      align={align}
      active={sort.field === field}
      direction={sort.direction}
      onClick={() => onSortColumn(field)}
      className={className}
    />
  );

  return (
    <Container size="3" mt="3">
      <Flex direction="column">
        <PageHeader title="Personal bests" iconSrc="/sanguine_icon_small.png">
          {boards.length === 0 ? (
            'So far, nothing interesting happens.'
          ) : (
            <>
              <span className="font-semibold text-white">
                {summary.times.toLocaleString('en-US')}
              </span>{' '}
              {summary.times === 1 ? 'time' : 'times'} on the boards across{' '}
              <span className="font-semibold text-white">{summary.bosses}</span>{' '}
              bosses and raids, set by{' '}
              <span className="font-semibold text-sanguine-bright">
                {summary.members}
              </span>{' '}
              {summary.members === 1 ? 'member' : 'members'}. Pick a row to see
              its whole board.
            </>
          )}
        </PageHeader>

        {boards.length > 0 && (
          <>
            <StickyToolbar>
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder="Search a boss, raid or member..."
                className="w-full sm:w-80"
              />
              <Select.Root
                value={sizeFilter}
                onValueChange={value => setSizeFilter(value as SizeFilter)}
                onOpenChange={onSelectOpenChange}
              >
                <Select.Trigger color="gray" />
                <Select.Content position="popper">
                  {SIZE_FILTERS.map(option => (
                    <Select.Item key={option.key} value={option.key}>
                      {`${option.label} (${boards.filter(option.test).length})`}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
            </StickyToolbar>

            <Box mt="2">
              <div
                className={`${rowGridClass} border-b border-gray-700 py-2.5 text-sm text-osrs-orange`}
              >
                {sortHeader('boss', 'Boss', 'left')}
                <span className="hidden md:block">Size</span>
                <span className="hidden md:block">Held by</span>
                <span className="text-right">Record</span>
                {sortHeader('set', 'Set', 'left', 'hidden md:flex')}
                {sortHeader('times', 'Times', 'right', 'justify-end')}
              </div>

              {results.length === 0 ? (
                <EmptyState />
              ) : (
                <div>
                  {results.map(({ board, memberHitIds }) => (
                    <BoardRow
                      key={board.categoryKey}
                      board={board}
                      imageSrc={bossImageByName[board.bossName]}
                      open={toggled[board.categoryKey] ?? results.length === 1}
                      onToggle={() => {
                        if (isGhostClick()) return;
                        setToggled(current => ({
                          ...current,
                          [board.categoryKey]: !(
                            current[board.categoryKey] ?? results.length === 1
                          ),
                        }));
                      }}
                      memberHitIds={memberHitIds}
                      nameByDiscordId={nameByDiscordId}
                    />
                  ))}
                </div>
              )}

              <Text
                as="p"
                size="1"
                className="border-t border-gray-800 py-3 text-gray-600"
              >
                {results.length === boards.length
                  ? `${boards.length} boards`
                  : `${results.length} of ${boards.length} boards`}
              </Text>
            </Box>
          </>
        )}

        {/* Bottom spacer */}
        <Box mb="6" />
      </Flex>
    </Container>
  );
}
