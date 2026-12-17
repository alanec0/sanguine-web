import {
  useLoaderData,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import {
  AlsoScene,
  FEWEST_ALSO_ROWS,
  memberAlsoRows,
} from '~/components/wrapped/AlsoScene';
import { BestsScene } from '~/components/wrapped/BestsScene';
import { BiggestScene } from '~/components/wrapped/BiggestScene';
import { BossesScene } from '~/components/wrapped/BossesScene';
import { ClanPointsScene } from '~/components/wrapped/ClanPointsScene';
import { CoinsScene } from '~/components/wrapped/CoinsScene';
import { CollectionLogScene } from '~/components/wrapped/CollectionLogScene';
import { CompetitionsScene } from '~/components/wrapped/CompetitionsScene';
import { KillsScene } from '~/components/wrapped/KillsScene';
import { DropsScene } from '~/components/wrapped/DropsScene';
import { LootScene } from '~/components/wrapped/LootScene';
import { GrandmasterScene } from '~/components/wrapped/GrandmasterScene';
import { isHighRank } from '~/components/wrapped/parts';
import { PetsScene } from '~/components/wrapped/PetsScene';
import { PluginScene } from '~/components/wrapped/PluginScene';
import { PodiumScene } from '~/components/wrapped/PodiumScene';
import { RaidKillsScene } from '~/components/wrapped/RaidKillsScene';
import { RaidsScene } from '~/components/wrapped/RaidsScene';
import { RankScene } from '~/components/wrapped/RankScene';
import { SlayerScene } from '~/components/wrapped/SlayerScene';
import { Story, type IScene } from '~/components/wrapped/Stage';
import {
  StandingScene,
  type IStanding,
} from '~/components/wrapped/StandingScene';
import { SummaryScene } from '~/components/wrapped/SummaryScene';
import { TeamEventsScene } from '~/components/wrapped/TeamEventsScene';
import { WelcomeScene } from '~/components/wrapped/WelcomeScene';
import { XpScene } from '~/components/wrapped/XpScene';
import { getWrappedMember } from '~/data/wrapped';
import { getDiscordLinks } from '~/services/discord-links.server';
import { getNicknameMapByDiscordIds } from '~/services/sanguine-service.server';
import {
  logWrappedView,
  requireWrappedYear,
} from '~/services/wrapped-service.server';
import dayjs from '~/utils/dayjs';
import { canonicalUrl, pageMeta } from '~/utils/seo';
import { placingsOf } from '~/utils/wrapped-placings';

export const meta: MetaFunction<typeof loader> = ({ data, location }) =>
  pageMeta({
    title: data ? `${data.name}'s ${data.year} Wrapped` : 'Sanguine Wrapped',
    description: data
      ? `${data.name}'s ${data.year} in the Sanguine clan.`
      : "A member's year in Sanguine.",
    pathname: location.pathname,
    ...(data && {
      image: {
        url: `${canonicalUrl(`${location.pathname}/card.png`)}?v=${encodeURIComponent(data.cardVersion)}`,
        width: 1200,
        height: 630,
      },
    }),
  });

export async function loader({ request, params }: LoaderFunctionArgs) {
  const { year, generatedAt, clan } = await requireWrappedYear(
    request,
    params.year,
  );
  const discordId = params.id ?? '';
  const member = await getWrappedMember(year, discordId);
  // The document names other members by id; anyone with no nickname has left the clan
  const nameOf = member
    ? await getNicknameMapByDiscordIds([
        discordId,
        ...(member.raids?.partners.map(partner => partner.discordId) ?? []),
      ])
    : {};
  const name = nameOf[discordId];
  if (!member || !name) {
    throw new Response('Not found', { status: 404 });
  }
  logWrappedView(request, { year, member: discordId, nickname: name });
  const daysInClan = dayjs().diff(dayjs(member.joined), 'day');
  return {
    year,
    cardVersion: generatedAt,
    name,
    daysInClan: Number.isFinite(daysInClan) ? daysInClan : null,
    member,
    pluginUsers: clan.pluginUsers,
    clanLog: clan.collectionLog,
    competitionsRan: clan.competitions,
    grandmasters: clan.grandmasters.length,
    links: getDiscordLinks(),
    partners: (member.raids?.partners ?? []).flatMap(partner => {
      const name = nameOf[partner.discordId];
      return name ? [{ name, count: partner.count }] : [];
    }),
  };
}

export default function WrappedMember() {
  const {
    year,
    name,
    daysInClan,
    member,
    partners,
    pluginUsers,
    clanLog,
    competitionsRan,
    grandmasters,
    links,
  } = useLoaderData<typeof loader>();
  const { entered, teamEvents, grandmasterSince } = member;
  const alsoRows = memberAlsoRows(member.extras, member.drops);
  const { capeRank, heldRank, drops, pets, kills, xp, raids } = member;
  const { slayer, clanPoints, raidKills } = member;
  const { personalBests, collectionLog, ranks } = member;
  const placings = placingsOf(member);
  const standings = [
    { board: 'drop points', rank: ranks.dropPoints },
    { board: 'loot value', rank: ranks.gp },
    { board: 'pets', rank: ranks.pets },
    { board: 'boss kills', rank: ranks.kills },
    { board: 'raids completed', rank: ranks.raidKills },
    { board: 'experience', rank: ranks.xp },
    { board: 'collection log', rank: ranks.collectionLog },
    { board: 'clan points', rank: ranks.clanPoints },
    { board: 'team raids', rank: ranks.raids },
    { board: 'Slayer tasks', rank: ranks.slayerTasks },
    { board: 'competitions entered', rank: ranks.competitions },
  ].filter(
    (standing): standing is IStanding =>
      standing.rank !== undefined && isHighRank(standing.rank),
  );

  const biggest = drops?.biggest;
  const scenes: (IScene | false | undefined)[] = [
    {
      id: 'welcome',
      render: nav => (
        <WelcomeScene
          nav={nav}
          year={year}
          name={name}
          daysInClan={daysInClan}
          capeRank={capeRank}
          heldRank={heldRank}
          accounts={member.accounts}
        />
      ),
    },
    drops && {
      id: 'drops',
      render: nav => (
        <DropsScene nav={nav} drops={drops} rank={ranks.dropPoints} />
      ),
    },
    drops &&
      drops.gp > 0 && {
        id: 'coins',
        render: nav => <CoinsScene nav={nav} gp={drops.gp} rank={ranks.gp} />,
      },
    biggest && {
      id: 'biggest',
      render: nav => <BiggestScene nav={nav} drop={biggest} />,
    },
    drops &&
      drops.items.length > 1 && {
        id: 'loot',
        render: nav => <LootScene nav={nav} items={drops.items} />,
      },
    drops &&
      drops.bosses.length > 0 && {
        id: 'bosses',
        render: nav => <BossesScene nav={nav} bosses={drops.bosses} />,
      },
    pets && {
      id: 'pets',
      render: nav => <PetsScene nav={nav} pets={pets} rank={ranks.pets} />,
    },
    kills && {
      id: 'kills',
      render: nav => <KillsScene nav={nav} kills={kills} rank={ranks.kills} />,
    },
    raidKills && {
      id: 'raid-kc',
      render: nav => (
        <RaidKillsScene
          nav={nav}
          raidKills={raidKills}
          rank={ranks.raidKills}
        />
      ),
    },
    xp && {
      id: 'xp',
      render: nav => <XpScene nav={nav} xp={xp} rank={ranks.xp} />,
    },
    grandmasterSince !== undefined && {
      id: 'grandmaster',
      render: nav => (
        <GrandmasterScene
          nav={nav}
          since={grandmasterSince}
          others={grandmasters - 1}
        />
      ),
    },
    clanLog && {
      id: 'collection-log',
      render: nav => (
        <CollectionLogScene
          nav={nav}
          log={collectionLog}
          clan={clanLog}
          rank={ranks.collectionLog}
        />
      ),
    },
    capeRank.pointsEnd > capeRank.pointsStart && {
      id: 'rank',
      render: nav => (
        <RankScene nav={nav} capeRank={capeRank} heldRank={heldRank} />
      ),
    },
    {
      id: 'raids',
      render: nav => (
        <RaidsScene
          nav={nav}
          raids={raids}
          partners={partners}
          rank={ranks.raids}
          submitUrl={links.raidSubmissions}
        />
      ),
    },
    slayer &&
      slayer.completed > 0 && {
        id: 'slayer',
        render: nav => (
          <SlayerScene nav={nav} slayer={slayer} rank={ranks.slayerTasks} />
        ),
      },
    clanPoints &&
      clanPoints.earned > 0 && {
        id: 'clan-points',
        render: nav => (
          <ClanPointsScene
            nav={nav}
            clanPoints={clanPoints}
            rank={ranks.clanPoints}
          />
        ),
      },
    entered && {
      id: 'competitions',
      render: nav => (
        <CompetitionsScene
          nav={nav}
          entered={entered}
          ran={competitionsRan}
          rank={ranks.competitions}
        />
      ),
    },
    placings.length > 0 && {
      id: 'podium',
      render: nav => <PodiumScene nav={nav} placings={placings} />,
    },
    teamEvents && {
      id: 'team-events',
      render: nav => <TeamEventsScene nav={nav} events={teamEvents} />,
    },
    personalBests && {
      id: 'bests',
      render: nav => <BestsScene nav={nav} personalBests={personalBests} />,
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
          uses={member.usesPlugin}
          users={pluginUsers}
          guideUrl={links.pluginGuide}
        />
      ),
    },
    standings.length > 0 && {
      id: 'standing',
      render: nav => <StandingScene nav={nav} standings={standings} />,
    },
    {
      id: 'summary',
      render: nav => (
        <SummaryScene nav={nav} year={year} name={name} member={member} />
      ),
    },
  ];

  return (
    <Story
      year={year}
      name={name}
      closeTo={`/wrapped/${year}`}
      scenes={scenes}
    />
  );
}

export { WrappedNotFound as ErrorBoundary } from '~/components/wrapped/NotFound';
