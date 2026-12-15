import { Fragment, useState } from 'react';
import {
  LoaderFunctionArgs,
  MetaFunction,
  Link,
  useLoaderData,
  useNavigate,
} from 'react-router';

import { Box, Container, Flex, Table, Text } from '@radix-ui/themes';
import { getBingo } from '~/services/bingo-service.server';
import type { IBingo } from '~/services/bingo-service.server';
import {
  getAdminBingo,
  getLatestAdminBingo,
} from '~/services/events-admin-service.server';
import { getBingoPeople } from '~/services/member-names.server';
import { getUsersWithNicknames } from '~/services/sanguine-service.server';
import { getCompetitionByIdOrNull } from '~/services/wom-api-service.server';
import { getItemNames } from '~/services/osrs-wiki-prices-service.server';
import { getAllUserAlts } from '~/data/user';
import { PageHeader } from '~/components/PageHeader';
import { BingoScoreChart } from '~/components/BingoScoreChart';
import { SectionHeading } from '~/components/SectionHeading';
import { EmptyState } from '~/components/EmptyState';
import { HeaderFact } from '~/components/HeaderFact';
import { ChipGroup } from '~/components/ChipGroup';
import { ILeaderBoard, LeaderBand } from '~/components/LeaderBand';
import {
  SortableHeaderCell,
  SortConfig,
} from '~/components/SortableHeaderCell';
import { MemberName, TaskArt } from '~/components/StatsParts';
import { TeamImagesProvider, TeamToken } from '~/components/TeamToken';
import {
  bingoTeamColors,
  bingoTeamImages,
  teamIconPath,
} from '~/utils/bingo-teams';
import { getTileImageUrl } from '~/utils/tile-race-images';
import { distinct } from '~/utils/tile-race-stats';
import {
  buildMemberStats,
  buildTeamTotals,
  scoreSeries,
  canonicalizeDropItems,
  groupBingoDropsByTile,
  guestKeys,
  rankSpoons,
  scorePerDrop,
  sumGainsByMember,
  tallyItems,
  type IBingoStatsDrop,
} from '~/utils/bingo-stats';
import { describeScore, metricsBesideScore } from '~/utils/competition-score';
import { buildItemNameIndex } from '~/utils/item-match';
import { getMetricType, humanizeMetric } from '~/utils/competition-images';
import { normalizeRsn } from '~/utils/collection-log';
import {
  BINGO_COMPETITION_ID,
  COMPETITION_SCORE_OVERRIDES,
  EVENTS_EXCLUDED_DISCORD_IDS,
} from '~/utils/events-config';
import {
  headerActionClass,
  PHONE_TABLE_SIZE,
  proseLinkClass,
  zebraStripeClass,
} from '~/utils/styles';
import { formatDate, formatDateRange, plural } from '~/utils/stats-format';
import { useLocalDayjs } from '~/utils/dayjs';
import { pageMeta } from '~/utils/seo';
import { bingoPath, bingoRef, HOME_BINGO_REF } from '~/utils/bingo-ref';
import { createCachedFetcher } from '~/utils/cached-fetcher';
import { useLiveRefresh } from '~/utils/use-live-refresh';
import { publicBingoEvent } from '~/utils/bingo-view';

export const meta: MetaFunction<typeof loader> = ({ location, data }) =>
  pageMeta({
    title:
      data?.slug && data.stats
        ? `${data.stats.event.name} stats`
        : 'Bingo Stats',
    description:
      'Who did what on the Sanguine bingo: drops, tiles and hours played by team and member.',
    pathname: location.pathname,
  });

/** A team's approved drops, with the submitter where the payload carries one. */
const dropsOf = (standing: {
  teamId: string;
  approvedDrops: (IBingo['standings'][number]['approvedDrops'][number] & {
    submittedByDiscordId?: string;
  })[];
}): IBingoStatsDrop[] =>
  standing.approvedDrops.map(drop => ({
    teamId: standing.teamId,
    tileIndex: drop.tileIndex,
    item: drop.item ?? null,
    note: drop.note,
    approvedAt: drop.approvedAt,
    memberId: drop.submittedByDiscordId ?? null,
  }));

const loadStats = async (ref: string) => {
  // /bingo/stats is Sanguine's latest bingo; /bingo/<slug>/stats is that bingo
  const slug = ref === HOME_BINGO_REF ? undefined : ref;
  // The admin read carries rosters and a submitter per approved drop, and keeps
  // serving the last bingo after it ends. Without it (no service token, older
  // API) the public payload still gives drops per team and tile, just nobody's
  // name; the member views then drop out.
  const [adminBingo, itemNames] = await Promise.all([
    (slug ? getAdminBingo(slug) : getLatestAdminBingo())
      // By slug the admin read also serves a cancelled bingo, which has no page
      .then(found => (found?.event.status === 'CANCELLED' ? null : found))
      .catch(() => null),
    // Real item names tell shorthand from a different item; without them only
    // typos are folded
    getItemNames().catch((): string[] => []),
  ]);
  // No answer at all from the events service is thrown, not read as "no bingo":
  // the cache below then keeps serving the stats it last worked out
  const bingo = adminBingo ?? (await getBingo(ref));
  if (!bingo || bingo.event.status === 'DRAFT') {
    return { stats: null, slug };
  }
  const now = new Date().toISOString();
  const rosters = (adminBingo?.standings ?? []).map(standing => ({
    teamId: standing.teamId,
    memberIds: standing.memberDiscordIds,
  }));
  // The item on a drop is whatever the submitter typed, so spellings and
  // shortened forms of one item are folded together before anything counts them
  const drops = canonicalizeDropItems(
    (adminBingo ?? bingo).standings.flatMap(dropsOf),
    buildItemNameIndex(itemNames),
  );

  // The WOM competition running beside the bingo says how much everyone played.
  // It is decoration here: without it the page is drops only.
  // A bingo names its own; the one in events-config is the fallback for Sanguine's.
  const competitionId =
    bingo.event.womCompetitionId ?? (slug ? null : BINGO_COMPETITION_ID);
  const competition =
    competitionId !== null && rosters.length > 0
      ? (await getCompetitionByIdOrNull(competitionId)) ?? null
      : null;
  const [users, alts] = competition
    ? await Promise.all([
        getUsersWithNicknames().catch(() => []),
        getAllUserAlts().catch(() => []),
      ])
    : [[], []];
  // WOM knows accounts by name; nicknames and alt names say whose they are
  const discordIdByRsn = new Map(
    [
      ...users.flatMap(user =>
        user.nickname ? [[user.nickname, user.discordId] as const] : [],
      ),
      ...alts.map(alt => [alt.altName, alt.discordId] as const),
      // Where teams are Discord roles, the name each player joined under is theirs
      ...(adminBingo?.standings ?? []).flatMap(standing =>
        Object.entries(standing.memberNames ?? {}).map(
          ([discordId, rsn]) => [rsn, discordId] as const,
        ),
      ),
    ]
      .filter(([, discordId]) => !EVENTS_EXCLUDED_DISCORD_IDS.has(discordId))
      .map(([rsn, discordId]) => [normalizeRsn(rsn), discordId] as const),
  );
  const compMetrics = competition?.metrics ?? [];
  const isMultiMetric = compMetrics.length > 1;
  const scoreOverride =
    competition && isMultiMetric
      ? COMPETITION_SCORE_OVERRIDES[competition.id]
      : undefined;
  const gainsByMember = sumGainsByMember(
    (competition?.participations ?? []).map(participation => ({
      rsn: participation.player.displayName,
      total: participation.progress.gained,
      gainedByMetric: Object.fromEntries(
        participation.deltas.map(delta => [delta.metric, delta.values.gained]),
      ),
    })),
    discordIdByRsn,
  );

  const members = buildMemberStats(
    rosters,
    drops,
    gainsByMember,
    scoreOverride,
  );
  const totals = buildTeamTotals(
    bingo.standings.map(standing => standing.teamId),
    drops,
    members,
  );
  const { nameByDiscordId, guestIds } = await getBingoPeople(
    adminBingo,
    members.map(member => member.memberId),
  );
  // A player from another clan has no profile here, and their Discord id is not
  // ours to publish: the page tells them apart by a stand-in key
  const guestKeyById = guestKeys(guestIds);
  const person = (discordId: string) => ({
    memberId: guestKeyById.get(discordId) ?? discordId,
    profileId: guestKeyById.has(discordId) ? null : discordId,
    memberName: nameByDiscordId[discordId] ?? null,
  });

  return {
    slug,
    stats: {
      event: publicBingoEvent(bingo.event),
      competition: competition
        ? {
            id: competition.id,
            // What a member's score is called: the override's name for it, or
            // what the competition's one metric counts
            scoreLabel: isMultiMetric
              ? scoreOverride?.label ?? 'Score'
              : getMetricType(competition.metric),
            // Only a total summed from several metrics needs explaining; one
            // metric under its own name says what it is
            scoreNote:
              scoreOverride && scoreOverride.metrics.length > 1
                ? describeScore(compMetrics, scoreOverride)
                : null,
            // A multi-metric competition shows its other metrics beside the total
            metrics: isMultiMetric
              ? metricsBesideScore(compMetrics, scoreOverride).map(metric => ({
                  key: metric,
                  label: humanizeMetric(metric),
                }))
              : [],
          }
        : null,
      tiles: bingo.board.tiles.map(tile => ({
        index: tile.index,
        name: tile.name || `Tile ${tile.index + 1}`,
        imageUrl:
          tile.imageUrl ??
          getTileImageUrl(tile.name, tile.description ?? undefined),
        quantity: tile.quantity,
      })),
      // Each team's score from the start to now, or to the end once it is over
      scoreRows: scoreSeries(
        bingo.standings.map(standing => ({
          teamId: standing.teamId,
          timeline: standing.timeline ?? [],
        })),
        bingo.event.startDate,
        now < bingo.event.endDate ? now : bingo.event.endDate,
      ),
      teams: bingo.standings.map(standing => ({
        teamId: standing.teamId,
        name: standing.name,
        rank: standing.rank,
        points: standing.points,
        tilePoints: standing.tilePoints,
        linePoints: standing.linePoints,
        completedTiles: standing.completedTiles,
        color: standing.color ?? null,
        icon: teamIconPath(standing),
        ...totals[standing.teamId],
      })),
      members: members.map(member => ({
        ...member,
        ...person(member.memberId),
      })),
      drops: drops.map(drop => ({
        ...drop,
        ...(drop.memberId
          ? person(drop.memberId)
          : { profileId: null, memberName: null }),
      })),
    },
  };
};

// The page refreshes itself, and the tally is the same for everyone: it is
// worked out once every few seconds per bingo, however many have it open
const readStats = createCachedFetcher('bingo-stats', loadStats, {
  ttlMs: 10_000,
});

export const loader = ({ params }: LoaderFunctionArgs) =>
  readStats(bingoRef(params.slug)).catch(() => ({
    stats: null,
    slug: params.slug,
  }));

type SortKey = 'name' | 'team' | 'drops' | 'score' | `metric:${string}`;

const ALL_TEAMS = 'all';

/** Hours and other scores to one decimal: 9.495 EHB reads as 9.5. */
const formatScore = (value: number): string =>
  value.toLocaleString('en-US', { maximumFractionDigits: 1 });

const formatGain = (value: number): string =>
  value.toLocaleString('en-US', { maximumFractionDigits: 2 });

/** A number that may not exist: gray dash when it doesn't, so a 0 stays a real 0. */
function Figure({
  value,
  format = formatScore,
  title,
}: {
  value: number | null | undefined;
  format?: (value: number) => string;
  title?: string;
}) {
  return value == null ? (
    <Text size="2" className="text-gray-600" title={title}>
      -
    </Text>
  ) : (
    <Text
      size="2"
      className={`tabular-nums ${value === 0 ? 'text-gray-600' : 'text-gray-100'}`}
      title={title}
    >
      {format(value)}
    </Text>
  );
}

export default function BingoStats() {
  const day = useLocalDayjs();
  const { stats, slug } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const [sort, setSort] = useState<SortConfig<SortKey>>({
    key: 'drops',
    direction: 'desc',
  });
  const [teamFilter, setTeamFilter] = useState(ALL_TEAMS);
  // Member rows whose drop list is unfolded beneath them (ids, any number open).
  const [openMembers, setOpenMembers] = useState<string[]>([]);
  const toggleMember = (memberId: string) =>
    setOpenMembers(prev =>
      prev.includes(memberId)
        ? prev.filter(id => id !== memberId)
        : [...prev, memberId],
    );
  // Drops keep coming while the bingo runs; a finished one no longer changes
  useLiveRefresh(stats?.event.status === 'ACTIVE');

  if (!stats) {
    return (
      <Container size="4" mt="3" pb="6" px="4">
        <PageHeader title="Bingo stats" iconSrc="/sanguine_icon_small.png">
          Drops, tiles and hours played by team and member. No bingo to tally
          yet.
        </PageHeader>
        <EmptyState>You check the log… nothing interesting happens.</EmptyState>
      </Container>
    );
  }

  const { event, competition, tiles, teams, members, drops, scoreRows } = stats;
  const colorByTeamId = bingoTeamColors(teams);
  const imageByTeamId = bingoTeamImages(teams);
  const teamName = (teamId: string): string =>
    teams.find(team => team.teamId === teamId)?.name ?? 'Unknown team';
  const scoreLabel = competition?.scoreLabel ?? '';
  // Mid-sentence the label reads lower case ("most hours"), unless it is an
  // abbreviation ("most EHB")
  const scoreWord =
    scoreLabel === scoreLabel.toUpperCase()
      ? scoreLabel
      : scoreLabel.toLowerCase();
  const metricColumns = competition?.metrics ?? [];

  // The public-payload fallback knows no rosters and no submitters; the member
  // views then have nothing to say and drop out.
  const hasMembers = members.length > 0;
  const dropMembers = members.filter(member => member.drops > 0);
  const byTile = groupBingoDropsByTile(drops);
  const tileAt = (tileIndex: number) =>
    tiles.find(tile => tile.index === tileIndex);
  const tileNameAt = (tileIndex: number): string =>
    tileAt(tileIndex)?.name ?? `Tile ${tileIndex + 1}`;
  const tilesWithDrops = tiles.filter(tile => byTile[tile.index]?.length);
  const totalScore = competition
    ? teams.reduce((sum, team) => sum + (team.score ?? 0), 0)
    : null;

  const toggleSort = (key: SortKey) =>
    setSort(prev =>
      prev.key === key
        ? { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: key === 'name' || key === 'team' ? 'asc' : 'desc' },
    );
  const sortValue = (member: (typeof members)[number]): number =>
    sort.key === 'score'
      ? member.score ?? -1
      : sort.key.startsWith('metric:')
        ? member.gainedByMetric[sort.key.slice('metric:'.length)] ?? -1
        : member.drops;
  const sortedMembers = members
    .filter(member => teamFilter === ALL_TEAMS || member.teamId === teamFilter)
    .sort((a, b) => {
      const direction = sort.direction === 'asc' ? 1 : -1;
      const nameOrder = (a.memberName ?? '').localeCompare(b.memberName ?? '');
      const dropsTiebreak = b.drops - a.drops;
      switch (sort.key) {
        case 'name':
          return direction * nameOrder || dropsTiebreak;
        case 'team':
          return (
            direction * teamName(a.teamId).localeCompare(teamName(b.teamId)) ||
            dropsTiebreak ||
            nameOrder
          );
        default:
          return (
            direction * (sortValue(a) - sortValue(b)) ||
            dropsTiebreak ||
            (b.score ?? -1) - (a.score ?? -1) ||
            nameOrder
          );
      }
    });

  const memberEntry = (member: (typeof members)[number], value: string) => ({
    key: member.memberId,
    iconSrc: imageByTeamId[member.teamId],
    iconAlt: teamName(member.teamId),
    label: member.memberName ?? 'Unknown',
    value,
    onClick: member.profileId
      ? () => navigate(`/users/${member.profileId}`)
      : undefined,
  });
  const spoons = rankSpoons(members);
  const boards: ILeaderBoard[] = [
    ...(dropMembers.length > 0
      ? [
          {
            key: 'drops',
            title: 'Most drops',
            valueClassName: 'text-gray-100',
            entries: dropMembers
              .slice(0, 3)
              .map(member => memberEntry(member, String(member.drops))),
          },
        ]
      : []),
    competition
      ? {
          key: 'score',
          title: `Most ${scoreWord}`,
          valueClassName: 'text-gray-100',
          entries: [...members]
            .filter(member => (member.score ?? 0) > 0)
            .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
            .slice(0, 3)
            .map(member => memberEntry(member, formatScore(member.score ?? 0))),
        }
      : {
          key: 'teams',
          title: 'Drops by team',
          valueClassName: 'text-gray-100',
          entries: [...teams]
            .sort((a, b) => b.drops - a.drops)
            .slice(0, 3)
            .map(team => ({
              key: team.teamId,
              iconSrc: imageByTeamId[team.teamId],
              iconAlt: '',
              label: team.name,
              value: String(team.drops),
            })),
        },
    spoons.length > 0
      ? {
          key: 'spoons',
          title: `Biggest spoons, ${scoreWord} per drop`,
          valueClassName: 'text-green-400',
          entries: spoons
            .slice(0, 3)
            .map(member =>
              memberEntry(
                member,
                formatScore(scorePerDrop(member.score, member.drops) ?? 0),
              ),
            ),
        }
      : {
          key: 'tiles',
          title: 'Most submitted tiles',
          valueClassName: 'text-gray-100',
          entries: [...tilesWithDrops]
            .sort((a, b) => byTile[b.index].length - byTile[a.index].length)
            .slice(0, 3)
            .map(tile => ({
              key: String(tile.index),
              iconSrc: tile.imageUrl ?? '/sanguine_icon_small.png',
              iconAlt: '',
              label: tile.name,
              value: String(byTile[tile.index].length),
            })),
        },
  ].filter(board => board.entries.length > 0);

  const log = [...drops].sort((a, b) =>
    b.approvedAt.localeCompare(a.approvedAt),
  );
  // #, Member, Team, Drops, then the score and one column per metric
  const memberColumnCount = 4 + (competition ? 1 + metricColumns.length : 0);

  return (
    <TeamImagesProvider value={imageByTeamId}>
      <Container size="4" mt="3" pb="6" px="4">
        <PageHeader
          title="Bingo stats"
          iconSrc="/sanguine_icon_small.png"
          action={
            // Individual standings live on the competition's own page
            competition && (
              <Link
                to={`/events/${competition.id}`}
                className={headerActionClass}
              >
                Competition standings →
              </Link>
            )
          }
        >
          {/* Labelled figures, as on the bingo page, rather than a sentence */}
          <span className="flex flex-wrap gap-x-8 gap-y-1">
            <span>
              <Link to={bingoPath(slug)} className={proseLinkClass}>
                {event.name}
              </Link>{' '}
              <span className="whitespace-nowrap text-gray-500">
                {formatDateRange(day, event.startDate, event.endDate)}
              </span>
            </span>
            <HeaderFact label="Teams">{teams.length}</HeaderFact>
            <HeaderFact label="Drops">{drops.length}</HeaderFact>
            <HeaderFact label="Tiles hit" hint={`of ${tiles.length}`}>
              {tilesWithDrops.length}
            </HeaderFact>
            {competition && totalScore !== null && totalScore > 0 && (
              <HeaderFact label={scoreLabel}>
                {formatScore(totalScore)}
              </HeaderFact>
            )}
          </span>
        </PageHeader>

        {boards.length > 0 && <LeaderBand boards={boards} />}

        <Flex direction="column" gap="6">
          <Box>
            <SectionHeading
              title="Teams"
              summary={
                competition?.scoreNote && (
                  <Text size="2" className="text-gray-500">
                    {competition.scoreNote}
                  </Text>
                )
              }
            />
            <Table.Root size={PHONE_TABLE_SIZE} mt="2">
              <Table.Header>
                <Table.Row>
                  {/* The rows are in rank order; a phone needs the room for the figures */}
                  <Table.ColumnHeaderCell className="hidden w-10 text-osrs-orange sm:table-cell">
                    #
                  </Table.ColumnHeaderCell>
                  <Table.ColumnHeaderCell className="text-osrs-orange">
                    Team
                  </Table.ColumnHeaderCell>
                  <Table.ColumnHeaderCell
                    justify="end"
                    className="text-osrs-orange"
                  >
                    Points
                  </Table.ColumnHeaderCell>
                  <Table.ColumnHeaderCell
                    justify="end"
                    className="hidden text-osrs-orange sm:table-cell"
                  >
                    Tiles
                  </Table.ColumnHeaderCell>
                  <Table.ColumnHeaderCell
                    justify="end"
                    className="text-osrs-orange"
                  >
                    Drops
                  </Table.ColumnHeaderCell>
                  {competition && (
                    <>
                      <Table.ColumnHeaderCell
                        justify="end"
                        className="text-osrs-orange"
                      >
                        {scoreLabel}
                      </Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell
                        justify="end"
                        className="hidden whitespace-nowrap text-osrs-orange md:table-cell"
                      >
                        {scoreLabel} / drop
                      </Table.ColumnHeaderCell>
                    </>
                  )}
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {teams.map(team => (
                  <Table.Row key={team.teamId} className={zebraStripeClass}>
                    <Table.Cell className="hidden sm:table-cell">
                      <Text size="2" className="text-gray-500">
                        {team.rank}
                      </Text>
                    </Table.Cell>
                    <Table.Cell>
                      <Flex align="center" gap="2">
                        <TeamToken
                          name={team.name}
                          color={colorByTeamId[team.teamId]}
                          teamId={team.teamId}
                          size="sm"
                        />
                        <Text size="2" className="text-gray-100">
                          {team.name}
                        </Text>
                        {team.members > 0 && (
                          <Text
                            size="1"
                            className="hidden text-gray-600 sm:inline"
                          >
                            {team.members} {plural(team.members, 'member')}
                          </Text>
                        )}
                      </Flex>
                    </Table.Cell>
                    <Table.Cell justify="end">
                      <Text
                        size="2"
                        className="tabular-nums text-osrs-gold"
                        title={`${team.tilePoints} from tiles, ${team.linePoints} from lines`}
                      >
                        {team.points}
                      </Text>
                    </Table.Cell>
                    <Table.Cell justify="end" className="hidden sm:table-cell">
                      <Text size="2" className="tabular-nums text-gray-300">
                        {team.completedTiles}
                        <span className="text-gray-600">/{tiles.length}</span>
                      </Text>
                    </Table.Cell>
                    <Table.Cell justify="end">
                      <Figure value={team.drops} />
                    </Table.Cell>
                    {competition && (
                      <>
                        <Table.Cell justify="end">
                          <Figure
                            value={team.score}
                            title={`${team.tracked} of ${team.members} members are in the WOM competition`}
                          />
                        </Table.Cell>
                        <Table.Cell
                          justify="end"
                          className="hidden md:table-cell"
                        >
                          <Figure
                            value={scorePerDrop(team.score, team.drops)}
                          />
                        </Table.Cell>
                      </>
                    )}
                  </Table.Row>
                ))}
              </Table.Body>
            </Table.Root>
          </Box>

          {/* A start, an end and at least one change between them */}
          {scoreRows.length > 2 && (
            <Box>
              <SectionHeading title="Score over time" />
              <BingoScoreChart
                rows={scoreRows}
                teams={teams.map(team => ({
                  teamId: team.teamId,
                  name: team.name,
                  color: colorByTeamId[team.teamId],
                }))}
              />
            </Box>
          )}

          {hasMembers && (
            <Box>
              <SectionHeading
                title="Members"
                summary={
                  <Text size="2" className="text-gray-500">
                    {dropMembers.length} of {members.length}{' '}
                    {plural(members.length, 'member')} have an approved drop;
                    click a row to see what they got
                  </Text>
                }
              />
              <Box mt="3">
                <ChipGroup
                  options={[
                    {
                      key: ALL_TEAMS,
                      label: 'All teams',
                      count: members.length,
                    },
                    ...teams.map(team => ({
                      key: team.teamId,
                      label: team.name,
                      iconSrc: imageByTeamId[team.teamId],
                      count: team.members,
                    })),
                  ]}
                  value={teamFilter}
                  onChange={setTeamFilter}
                />
              </Box>
              <Table.Root size={PHONE_TABLE_SIZE} mt="2">
                <Table.Header>
                  <Table.Row>
                    <Table.ColumnHeaderCell className="w-10 text-osrs-orange">
                      #
                    </Table.ColumnHeaderCell>
                    <SortableHeaderCell
                      label="Member"
                      columnKey="name"
                      activeSort={sort}
                      onToggle={() => toggleSort('name')}
                    />
                    <SortableHeaderCell
                      label="Team"
                      columnKey="team"
                      activeSort={sort}
                      onToggle={() => toggleSort('team')}
                      className="hidden sm:table-cell"
                    />
                    <SortableHeaderCell
                      label="Drops"
                      columnKey="drops"
                      activeSort={sort}
                      onToggle={() => toggleSort('drops')}
                      align="right"
                    />
                    {competition && (
                      <SortableHeaderCell
                        label={scoreLabel}
                        columnKey="score"
                        activeSort={sort}
                        onToggle={() => toggleSort('score')}
                        align="right"
                      />
                    )}
                    {metricColumns.map(column => (
                      <SortableHeaderCell
                        key={column.key}
                        label={column.label}
                        columnKey={`metric:${column.key}`}
                        activeSort={sort}
                        onToggle={() => toggleSort(`metric:${column.key}`)}
                        align="right"
                        className="hidden md:table-cell"
                      />
                    ))}
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {sortedMembers.map((member, i) => {
                    const open = openMembers.includes(member.memberId);
                    const detailId = `member-drops-${member.memberId}`;
                    const ownDrops = drops.filter(
                      drop => drop.memberId === member.memberId,
                    );
                    const expandable = ownDrops.length > 0;
                    // Stripe by position, not `even:`: the unfolded detail row
                    // is an extra <tr> and must share its member's tint.
                    const stripe = i % 2 === 1 ? 'bg-sanguine-red/[0.05]' : '';
                    return (
                      <Fragment key={member.memberId}>
                        <Table.Row
                          className={`${
                            expandable
                              ? 'cursor-pointer hover:bg-sanguine-red/[0.09]'
                              : ''
                          } ${stripe}`}
                          onClick={
                            expandable
                              ? () => toggleMember(member.memberId)
                              : undefined
                          }
                        >
                          <Table.Cell>
                            <Text size="2" className="text-gray-500">
                              {i + 1}
                            </Text>
                          </Table.Cell>
                          <Table.Cell>
                            <MemberName
                              memberId={member.profileId}
                              memberName={member.memberName}
                              // The link navigates; it mustn't also unfold the row.
                              onClick={e => e.stopPropagation()}
                            />
                          </Table.Cell>
                          <Table.Cell className="hidden sm:table-cell">
                            <Flex align="center" gap="2">
                              <TeamToken
                                name={teamName(member.teamId)}
                                color={colorByTeamId[member.teamId]}
                                teamId={member.teamId}
                                size="sm"
                              />
                              <Text size="2" className="text-gray-300">
                                {teamName(member.teamId)}
                              </Text>
                            </Flex>
                          </Table.Cell>
                          <Table.Cell justify="end">
                            {expandable ? (
                              <button
                                type="button"
                                aria-expanded={open}
                                aria-controls={detailId}
                                aria-label={`${open ? 'Hide' : 'Show'} ${
                                  member.memberName ?? 'this member'
                                }'s drops`}
                                onClick={e => {
                                  e.stopPropagation();
                                  toggleMember(member.memberId);
                                }}
                                className="whitespace-nowrap text-sm tabular-nums text-gray-100"
                              >
                                <span
                                  aria-hidden
                                  className="mr-1 text-xs text-gray-500"
                                >
                                  {open ? '▼' : '▶'}
                                </span>
                                {member.drops}
                              </button>
                            ) : (
                              <Figure value={0} />
                            )}
                          </Table.Cell>
                          {competition && (
                            <Table.Cell justify="end">
                              <Figure
                                value={member.score}
                                title={
                                  member.score === null
                                    ? 'Not in the WOM competition'
                                    : undefined
                                }
                              />
                            </Table.Cell>
                          )}
                          {metricColumns.map(column => (
                            <Table.Cell
                              key={column.key}
                              justify="end"
                              className="hidden md:table-cell"
                            >
                              <Figure
                                value={
                                  member.score === null
                                    ? null
                                    : member.gainedByMetric[column.key] ?? 0
                                }
                                format={formatGain}
                              />
                            </Table.Cell>
                          ))}
                        </Table.Row>
                        {open && (
                          <Table.Row id={detailId} className={stripe}>
                            <Table.Cell
                              colSpan={memberColumnCount}
                              className="pb-3 pt-0"
                            >
                              <Flex
                                direction="column"
                                gap="1"
                                className="pl-4 pt-2 sm:pl-10"
                              >
                                {Object.entries(groupBingoDropsByTile(ownDrops))
                                  .sort(
                                    ([, a], [, b]) =>
                                      b.length - a.length ||
                                      a[0].tileIndex - b[0].tileIndex,
                                  )
                                  .map(([tileIndex, tileDrops]) => {
                                    const art = tileAt(
                                      Number(tileIndex),
                                    )?.imageUrl;
                                    const said = distinct(
                                      tileDrops.flatMap(drop => [
                                        drop.item,
                                        drop.note && `“${drop.note}”`,
                                      ]),
                                    );
                                    return (
                                      // Dates sit beside the tile on wide screens
                                      // and tuck under it at phone width, so
                                      // names never wrap a word per line.
                                      <Flex
                                        key={tileIndex}
                                        direction={{
                                          initial: 'column',
                                          sm: 'row',
                                        }}
                                        align={{
                                          initial: 'start',
                                          sm: 'center',
                                        }}
                                        justify="between"
                                        gap={{ initial: '0', sm: '3' }}
                                      >
                                        <Flex
                                          align="center"
                                          gap="2"
                                          className="min-w-0"
                                        >
                                          {art && <TaskArt src={art} />}
                                          <Text
                                            size="2"
                                            className="text-gray-200"
                                          >
                                            <span className="whitespace-nowrap">
                                              {tileNameAt(Number(tileIndex))}
                                            </span>
                                            {tileDrops.length > 1 && (
                                              <span className="text-gray-100">
                                                {' '}
                                                ×{tileDrops.length}
                                              </span>
                                            )}
                                            {said.length > 0 && (
                                              <span className="text-gray-400">
                                                {' '}
                                                {said.join(', ')}
                                              </span>
                                            )}
                                          </Text>
                                        </Flex>
                                        <Text
                                          size="2"
                                          className="shrink-0 whitespace-nowrap pl-8 text-gray-500 sm:pl-0"
                                        >
                                          {distinct(
                                            tileDrops.map(drop =>
                                              formatDate(day, drop.approvedAt),
                                            ),
                                          ).join(', ')}
                                        </Text>
                                      </Flex>
                                    );
                                  })}
                              </Flex>
                            </Table.Cell>
                          </Table.Row>
                        )}
                      </Fragment>
                    );
                  })}
                </Table.Body>
              </Table.Root>
            </Box>
          )}

          {drops.length === 0 ? (
            <EmptyState>No approved drops yet.</EmptyState>
          ) : (
            <>
              <Box>
                <SectionHeading
                  title="Tiles"
                  summary={
                    <Text size="2" className="text-gray-500">
                      {tilesWithDrops.length} of {tiles.length}{' '}
                      {plural(tiles.length, 'tile')} got a drop
                    </Text>
                  }
                />
                <Table.Root size={PHONE_TABLE_SIZE} mt="2">
                  <Table.Header>
                    <Table.Row>
                      <Table.ColumnHeaderCell className="text-osrs-orange">
                        Tile
                      </Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell className="text-osrs-orange">
                        Teams
                      </Table.ColumnHeaderCell>
                      {hasMembers && (
                        <Table.ColumnHeaderCell className="hidden text-osrs-orange md:table-cell md:w-2/5">
                          Members
                        </Table.ColumnHeaderCell>
                      )}
                      <Table.ColumnHeaderCell
                        justify="end"
                        className="w-12 text-osrs-orange sm:w-16"
                      >
                        Drops
                      </Table.ColumnHeaderCell>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {tiles.map(tile => {
                      const dropsHere = byTile[tile.index] ?? [];
                      const itemsHere = tallyItems(dropsHere);
                      // Teams in standings order, each with its own count
                      const teamsHere = teams
                        .map(team => ({
                          team,
                          count: dropsHere.filter(
                            drop => drop.teamId === team.teamId,
                          ).length,
                        }))
                        .filter(({ count }) => count > 0);
                      const membersHere = members
                        .map(member => ({
                          member,
                          count: dropsHere.filter(
                            drop => drop.memberId === member.memberId,
                          ).length,
                        }))
                        .filter(({ count }) => count > 0)
                        .sort((a, b) => b.count - a.count);
                      return (
                        <Table.Row
                          key={tile.index}
                          className={zebraStripeClass}
                        >
                          <Table.Cell>
                            <Flex align="center" gap="2">
                              {tile.imageUrl && <TaskArt src={tile.imageUrl} />}
                              <Box className="min-w-0">
                                <Text
                                  as="div"
                                  size="2"
                                  className={
                                    dropsHere.length
                                      ? 'text-gray-200'
                                      : 'text-gray-600'
                                  }
                                >
                                  {tile.name}
                                  {tile.quantity > 1 && (
                                    <span className="text-osrs-gold">
                                      {' '}
                                      ×{tile.quantity}
                                    </span>
                                  )}
                                </Text>
                                {/* What actually dropped, where submitters said */}
                                {itemsHere.length > 0 && (
                                  <Text
                                    as="div"
                                    size="1"
                                    className="text-gray-500"
                                  >
                                    {itemsHere
                                      .map(({ name, count }) =>
                                        count > 1 ? `${name} ×${count}` : name,
                                      )
                                      .join(', ')}
                                  </Text>
                                )}
                              </Box>
                            </Flex>
                          </Table.Cell>
                          <Table.Cell>
                            <Flex align="center" gap="3" wrap="wrap">
                              {teamsHere.map(({ team, count }) => (
                                <Flex key={team.teamId} align="center" gap="1">
                                  <TeamToken
                                    name={team.name}
                                    color={colorByTeamId[team.teamId]}
                                    teamId={team.teamId}
                                    size="sm"
                                  />
                                  <Text
                                    size="2"
                                    className="tabular-nums text-gray-400"
                                  >
                                    {count}
                                  </Text>
                                </Flex>
                              ))}
                            </Flex>
                          </Table.Cell>
                          {hasMembers && (
                            <Table.Cell className="hidden md:table-cell">
                              <Text size="2" className="text-gray-500">
                                {membersHere.map(({ member, count }, i) => (
                                  <span key={member.memberId}>
                                    <MemberName
                                      memberId={member.profileId}
                                      memberName={member.memberName}
                                    />
                                    {count > 1 && (
                                      <span className="text-gray-500">
                                        {' '}
                                        ×{count}
                                      </span>
                                    )}
                                    {i < membersHere.length - 1 && ', '}
                                  </span>
                                ))}
                              </Text>
                            </Table.Cell>
                          )}
                          <Table.Cell justify="end">
                            <Figure value={dropsHere.length} />
                          </Table.Cell>
                        </Table.Row>
                      );
                    })}
                  </Table.Body>
                </Table.Root>
              </Box>

              <Box>
                <SectionHeading
                  title="Drop log"
                  summary={
                    <Text size="2" className="text-gray-500">
                      every approved submission, newest first
                    </Text>
                  }
                />
                <Table.Root size={PHONE_TABLE_SIZE} mt="2">
                  <Table.Header>
                    <Table.Row>
                      <Table.ColumnHeaderCell className="w-20 text-osrs-orange">
                        Date
                      </Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell className="text-osrs-orange">
                        Team
                      </Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell className="text-osrs-orange">
                        Drop
                      </Table.ColumnHeaderCell>
                      {hasMembers && (
                        <Table.ColumnHeaderCell className="hidden text-osrs-orange md:table-cell">
                          Member
                        </Table.ColumnHeaderCell>
                      )}
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {log.map((drop, i) => (
                      <Table.Row
                        key={`${drop.teamId}-${drop.tileIndex}-${i}`}
                        className={zebraStripeClass}
                      >
                        <Table.Cell>
                          <Text
                            size="2"
                            className="whitespace-nowrap text-gray-500"
                          >
                            {formatDate(day, drop.approvedAt)}
                          </Text>
                        </Table.Cell>
                        <Table.Cell>
                          <Flex align="center" gap="2">
                            <TeamToken
                              name={teamName(drop.teamId)}
                              color={colorByTeamId[drop.teamId]}
                              teamId={drop.teamId}
                              size="sm"
                            />
                            <Text
                              size="2"
                              className="hidden text-gray-100 sm:inline"
                            >
                              {teamName(drop.teamId)}
                            </Text>
                          </Flex>
                        </Table.Cell>
                        <Table.Cell>
                          <Text size="2" className="text-gray-200">
                            {drop.item ?? tileNameAt(drop.tileIndex)}
                            {drop.item && (
                              <span className="text-gray-500">
                                {' '}
                                for {tileNameAt(drop.tileIndex)}
                              </span>
                            )}
                            {drop.note && (
                              <span className="text-gray-400">
                                {' '}
                                “{drop.note}”
                              </span>
                            )}
                          </Text>
                        </Table.Cell>
                        {hasMembers && (
                          <Table.Cell className="hidden md:table-cell">
                            <MemberName
                              memberId={drop.profileId}
                              memberName={drop.memberName}
                            />
                          </Table.Cell>
                        )}
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table.Root>
              </Box>
            </>
          )}
        </Flex>
      </Container>
    </TeamImagesProvider>
  );
}
