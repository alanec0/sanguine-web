import { Fragment } from 'react';
import {
  Link,
  redirect,
  useLoaderData,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import {
  Drips,
  Ghost,
  Heap,
  heapHeight,
  Pool,
  Tiles,
} from '~/components/wrapped/backdrops';
import {
  AlsoScene,
  clanAlsoRows,
  FEWEST_ALSO_ROWS,
} from '~/components/wrapped/AlsoScene';
import { BiggestScene } from '~/components/wrapped/BiggestScene';
import {
  FIND_PARAM,
  findMembers,
  FinderScene,
} from '~/components/wrapped/FinderScene';
import { PluginScene } from '~/components/wrapped/PluginScene';
import { ClanScene, type ILeader } from '~/components/wrapped/ClanScene';
import { killBars } from '~/components/wrapped/KillsScene';
import { raidBars, raidPicture } from '~/components/wrapped/RaidKillsScene';
import { Story, type IScene } from '~/components/wrapped/Stage';
import { ClanWelcomeScene } from '~/components/wrapped/WelcomeScene';
import { skillBars } from '~/components/wrapped/XpScene';
import { getWrappedRoster } from '~/data/wrapped';
import { getDiscordLinks } from '~/services/discord-links.server';
import { getUsersWithNicknames } from '~/services/sanguine-service.server';
import { requireWrappedYear } from '~/services/wrapped-service.server';
import { capeRankForPoints } from '~/utils/clan-ranks';
import {
  getBossImageUrl,
  getCompetitionImageUrl,
  humanizeMetric,
} from '~/utils/competition-images';
import dayjs from '~/utils/dayjs';
import { pageMeta } from '~/utils/seo';
import { formatGp, SLAYER_ICON } from '~/utils/slayer';
import { formatCount as count, plural } from '~/utils/stats-format';
import { proseLinkClass } from '~/utils/styles';
import type { IWrappedClan } from '~/utils/wrapped.server';

export const meta: MetaFunction<typeof loader> = ({ data, location }) =>
  pageMeta({
    title: `Sanguine Wrapped ${data?.year ?? ''}`.trim(),
    description: "The year in Sanguine: the clan's, and every member's.",
    pathname: location.pathname,
  });

type Board = keyof IWrappedClan['leaders'];

const FINDER_ID = 'find';

export async function loader({ request, params }: LoaderFunctionArgs) {
  const { year, published, clan } = await requireWrappedYear(
    request,
    params.year,
  );
  const [roster, users] = await Promise.all([
    getWrappedRoster(year),
    getUsersWithNicknames(),
  ]);
  const compiled = new Set(roster);
  const members = users
    .flatMap(({ discordId, nickname, points }) =>
      nickname && compiled.has(discordId)
        ? [{ discordId, nickname, rank: capeRankForPoints(points) }]
        : [],
    )
    .sort((a, b) => a.nickname.localeCompare(b.nickname));
  // The finder sent as a form, with scripts off: to the first match, as Enter is with them on
  const sought = new URL(request.url).searchParams.get(FIND_PARAM);
  if (sought !== null) {
    const [first] = findMembers(members, sought);
    throw redirect(
      `/wrapped/${year}${first ? `/${first.discordId}` : `#${FINDER_ID}`}`,
    );
  }
  // A leader is named and linked only where their own year can be opened
  const nameOf = new Map(members.map(m => [m.discordId, m.nickname]));
  const named = (discordId: string, value = 0, place = 1): ILeader[] => {
    const name = nameOf.get(discordId);
    return name ? [{ discordId, name, value, place }] : [];
  };
  // Sent as the lists below, of those who can be named
  const { leaders, biggestTo = [], grandmasters, ...totals } = clan;

  return {
    year,
    published,
    clan: totals,
    members,
    leaders: Object.fromEntries(
      Object.entries(leaders).map(([board, onBoard]) => [
        board,
        onBoard.flatMap(({ discordId, value }) =>
          named(
            discordId,
            value,
            onBoard.findIndex(other => other.value === value) + 1,
          ),
        ),
      ]),
    ) as Record<Board, ILeader[]>,
    // Everyone the biggest drop went to, with the drops of those who cannot be named
    holders: biggestTo.flatMap(({ discordId, count }) =>
      named(discordId, count),
    ),
    biggestDrops: biggestTo.reduce((total, { count }) => total + count, 0),
    grandmasters: grandmasters.flatMap(discordId => named(discordId)),
    links: getDiscordLinks(),
  };
}

export default function WrappedYear() {
  const {
    year,
    published,
    clan,
    members,
    leaders,
    holders,
    biggestDrops,
    grandmasters,
    links,
  } = useLoaderData<typeof loader>();
  const { drops, pets, kills, raidKills, xp } = clan;
  const biggest = drops?.biggest;
  const othersDrops =
    biggestDrops - holders.reduce((total, { value }) => total + value, 0);
  const alsoRows = clanAlsoRows(clan.extras, drops);
  const { teamEvents } = clan;
  const teamDrops = teamEvents.reduce((total, event) => total + event.drops, 0);
  const memberLink = ({ discordId, name }: ILeader) => (
    <Link to={`/wrapped/${year}/${discordId}`} className={proseLinkClass}>
      {name}
    </Link>
  );
  /** "Name had the most: 1,234." */
  const most = (board: Board, format = count) => {
    const [first] = leaders[board];
    return (
      first?.place === 1 && (
        <>
          {memberLink(first)} had the most:{' '}
          <span className="text-white">{format(first.value)}</span>.
        </>
      )
    );
  };

  const scenes: (IScene | false | undefined)[] = [
    {
      id: 'welcome',
      render: nav => (
        <ClanWelcomeScene
          nav={nav}
          year={year}
          members={clan.members}
          finderId={FINDER_ID}
        />
      ),
    },
    drops && {
      id: 'drops',
      render: nav => (
        <ClanScene
          nav={nav}
          year={year}
          value={drops.points}
          caption={`drop ${plural(drops.points, 'point')} earned by the clan`}
          leaders={leaders.dropPoints}
          backdrop={<Drips />}
        >
          From <span className="text-white">{count(drops.count)}</span>{' '}
          {plural(drops.count, 'drop')}. The busiest day was{' '}
          {dayjs(drops.bestDay.date).format('MMMM Do')}, with{' '}
          <span className="text-white">{count(drops.bestDay.count)}</span>.
        </ClanScene>
      ),
    },
    drops &&
      drops.gp > 0 && {
        id: 'coins',
        render: nav => (
          <ClanScene
            nav={nav}
            year={year}
            value={drops.gp}
            caption={`${count(drops.gp)} coins`}
            gold
            format={formatGp}
            leaders={leaders.gp}
            backdrop={<Heap gp={drops.gp} />}
            floor={heapHeight(drops.gp)}
          >
            The clan&apos;s drops, valued at Grand Exchange prices.
          </ClanScene>
        ),
      },
    biggest && {
      id: 'biggest',
      render: nav => (
        <BiggestScene nav={nav} drop={biggest}>
          The clan&apos;s biggest drop of the year
          {biggest.bossName && (
            <>
              , from <span className="text-white">{biggest.bossName}</span>
            </>
          )}
          .{' '}
          {biggestDrops > 1 && (
            <>
              It dropped{' '}
              <span className="text-white">{count(biggestDrops)}</span> times.{' '}
            </>
          )}
          {holders.length > 0 && (
            <>
              It went to{' '}
              {holders.map((holder, index) => (
                <Fragment key={holder.discordId}>
                  {index > 0 && ', '}
                  <span className="whitespace-nowrap">
                    {memberLink(holder)}
                    {holder.value > 1 && <> x{holder.value}</>}
                  </span>
                </Fragment>
              ))}
              {othersDrops > 0 && <> and {count(othersDrops)} more</>}.
            </>
          )}
        </BiggestScene>
      ),
    },
    pets && {
      id: 'pets',
      render: nav => (
        <ClanScene
          nav={nav}
          year={year}
          value={pets.count}
          caption={`${plural(pets.count, 'pet')} across the clan`}
          leaders={leaders.pets}
          backdrop={<Pool />}
        >
          <span className="text-white">{count(pets.members)}</span>{' '}
          {plural(pets.members, 'member')} got at least one.
        </ClanScene>
      ),
    },
    kills && {
      id: 'kills',
      render: nav => (
        <ClanScene
          nav={nav}
          year={year}
          value={kills.total}
          caption={`boss ${plural(kills.total, 'kill')} by the clan`}
          backdrop={
            <Ghost
              src={getBossImageUrl(humanizeMetric(kills.bosses[0].metric))}
            />
          }
          bars={killBars(kills.bosses)}
        >
          {most('kills')}
        </ClanScene>
      ),
    },
    raidKills && {
      id: 'raid-kc',
      render: nav => (
        <ClanScene
          nav={nav}
          year={year}
          value={raidKills.total}
          caption={`${plural(raidKills.total, 'raid')} completed by the clan`}
          backdrop={<Ghost src={raidPicture(raidKills.raids[0].metric)} />}
          bars={raidBars(raidKills.raids)}
        >
          {most('raidKills')}
        </ClanScene>
      ),
    },
    xp && {
      id: 'xp',
      render: nav => (
        <ClanScene
          nav={nav}
          year={year}
          value={xp.total}
          caption={`${count(xp.total)} experience gained`}
          format={formatGp}
          backdrop={
            <Tiles
              src={getCompetitionImageUrl(xp.skills[0].metric)}
              size={50}
              className="opacity-15"
            />
          }
          bars={skillBars(xp.skills)}
        >
          {most('xp', formatGp)}
        </ClanScene>
      ),
    },
    grandmasters.length > 0 && {
      id: 'grandmasters',
      render: nav => (
        <ClanScene
          nav={nav}
          year={year}
          value={grandmasters.length}
          caption={`${plural(grandmasters.length, 'member')} took the clan's Grandmaster rank`}
          gold
          backdrop={<Pool />}
        >
          {grandmasters.map((grandmaster, index) => (
            <Fragment key={grandmaster.discordId}>
              {index > 0 &&
                (index === grandmasters.length - 1 ? ' and ' : ', ')}
              {memberLink(grandmaster)}
            </Fragment>
          ))}
          .
        </ClanScene>
      ),
    },
    clan.raids > 0 && {
      id: 'raids',
      render: nav => (
        <ClanScene
          nav={nav}
          year={year}
          value={clan.raids}
          caption={`team ${plural(clan.raids, 'raid')} completed`}
          leaders={leaders.raids}
          backdrop={<Pool />}
        >
          Every raid finished with a clanmate and sent in with{' '}
          <span className="text-white">/submitraid</span> pays everyone on it{' '}
          <span className="text-osrs-gold">clan points</span>.
        </ClanScene>
      ),
    },
    clan.slayerTasks > 0 && {
      id: 'slayer',
      render: nav => (
        <ClanScene
          nav={nav}
          year={year}
          value={clan.slayerTasks}
          caption={`Sanguine Slayer ${plural(clan.slayerTasks, 'task')} completed`}
          leaders={leaders.slayerTasks}
          backdrop={
            <Tiles src={SLAYER_ICON} size={50} className="opacity-10" />
          }
        />
      ),
    },
    clan.clanPoints > 0 && {
      id: 'clan-points',
      render: nav => (
        <ClanScene
          nav={nav}
          year={year}
          value={clan.clanPoints}
          caption={`clan ${plural(clan.clanPoints, 'point')} earned`}
          gold
          leaders={leaders.clanPoints}
          backdrop={<Tiles />}
        />
      ),
    },
    clan.competitions > 0 && {
      id: 'competitions',
      render: nav => (
        <ClanScene
          nav={nav}
          year={year}
          value={clan.competitions}
          caption={`clan ${plural(clan.competitions, 'competition')} run`}
          leaders={leaders.competitions}
          backdrop={<Drips />}
        >
          These members took part in the most.
        </ClanScene>
      ),
    },
    teamEvents.length > 0 && {
      id: 'team-events',
      render: nav => (
        <ClanScene
          nav={nav}
          year={year}
          value={teamDrops}
          caption={`${plural(teamDrops, 'drop')} sent in across ${count(teamEvents.length)} team ${plural(teamEvents.length, 'event')}`}
          backdrop={<Pool />}
        >
          {teamEvents.map(event => (
            <span key={`${event.name}:${event.endsAt}`} className="block">
              <span className="text-white">{event.name}</span>:{' '}
              {count(event.teams)} teams
              {event.winner && (
                <>
                  , won by <span className="text-white">{event.winner}</span>
                </>
              )}
              .
            </span>
          ))}
        </ClanScene>
      ),
    },
    alsoRows.length >= FEWEST_ALSO_ROWS && {
      id: 'also',
      render: nav => <AlsoScene nav={nav} year={year} rows={alsoRows} />,
    },
    {
      id: 'plugin',
      render: nav => (
        <PluginScene
          nav={nav}
          uses={false}
          users={clan.pluginUsers}
          guideUrl={links.pluginGuide}
        />
      ),
    },
    clan.personalBests > 0 && {
      id: 'bests',
      render: nav => (
        <ClanScene
          nav={nav}
          year={year}
          value={clan.personalBests}
          caption={`personal ${plural(clan.personalBests, 'best')} set`}
          backdrop={<Drips />}
        >
          {clan.bounties > 0 && (
            <>
              Members also made{' '}
              <span className="text-white">{count(clan.bounties)}</span>{' '}
              {plural(clan.bounties, 'bounty claim')}.
            </>
          )}
        </ClanScene>
      ),
    },
    {
      id: FINDER_ID,
      render: nav => (
        <FinderScene
          nav={nav}
          year={year}
          members={members}
          published={published}
        />
      ),
    },
  ];

  return (
    <Story year={year} name="the clan" findId={FINDER_ID} scenes={scenes} />
  );
}

export { WrappedNotFound as ErrorBoundary } from '~/components/wrapped/NotFound';
