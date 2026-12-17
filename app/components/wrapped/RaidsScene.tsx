import { gameCase, getCompetitionImageUrl } from '~/utils/competition-images';
import { formatCount as count, plural } from '~/utils/stats-format';
import type { IWrappedMember, IWrappedRank } from '~/utils/wrapped.server';
import { ChannelLink, ClanRank, Figure, Say, slamClass, Tally } from './parts';
import { Scene, type ISceneNav } from './Stage';

interface IRaidPartner {
  name: string;
  count: number;
}

interface IRaidsSceneProps {
  nav: ISceneNav;
  /** Absent for a member with no team raid approved this year. */
  raids?: NonNullable<IWrappedMember['raids']>;
  /** The clanmates raided with most, most first; those who have left are not among them. */
  partners: IRaidPartner[];
  rank?: IWrappedRank;
  /** The Discord channel raids are submitted in. */
  submitUrl: string | null;
}

const caption = (raids: number) =>
  `team ${plural(raids, 'raid')} with clanmates`;

const OTHER_PARTNERS = 3;
const RAIDS = ['chambers_of_xeric', 'theatre_of_blood', 'tombs_of_amascut'];

/**
 * Team raids with clanmates and who they were with, on the one red field: the scene is about
 * people. First-time teammates are said only when some were not: in the year raids began to
 * be recorded, every teammate is a first. Few members submit raids, so one with none is told
 * how instead of being skipped.
 */
export function RaidsScene({
  nav,
  raids,
  partners,
  rank,
  submitUrl,
}: IRaidsSceneProps) {
  if (!raids) {
    return (
      <Scene nav={nav}>
        <div className="flex justify-center gap-5">
          {RAIDS.map(raid => (
            <img
              key={raid}
              src={getCompetitionImageUrl(raid)}
              alt=""
              className="h-20 w-20 object-contain"
            />
          ))}
        </div>
        <Figure caption={caption(0)}>0</Figure>
        <Say>
          Finish a raid with a clanmate, send the screenshot in with{' '}
          <span className="text-white">/submitraid</span>, and everyone on it
          earns <span className="text-osrs-gold">clan points</span>, with extra
          the first time you raid with someone.
        </Say>
        {submitUrl && (
          <ChannelLink href={submitUrl}>Open the raid channel</ChannelLink>
        )}
      </Scene>
    );
  }

  const [closest, ...others] = partners;
  return (
    <Scene nav={nav} field="blood">
      <Figure caption={caption(raids.count)}>
        <Tally value={raids.count} />
      </Figure>
      {closest && (
        <div className="mx-auto w-full max-w-sm text-center">
          <p className="text-lg text-white/60">Most often with</p>
          <p
            className={`break-words text-4xl leading-tight text-sanguine-bright sm:text-5xl ${slamClass}`}
          >
            {closest.name}
          </p>
          <ul className="mt-1 text-left text-xl">
            {[closest, ...others.slice(0, OTHER_PARTNERS)].map(partner => (
              <li
                key={partner.name}
                className="flex justify-between gap-3 py-0.5"
              >
                <span className="truncate text-sanguine-bright">
                  {partner.name}
                </span>
                <span className="text-white">{count(partner.count)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Say>
        You raided with{' '}
        <span className="text-white">{count(raids.teammates)}</span>{' '}
        {plural(raids.teammates, 'clanmate')}
        {raids.newTeammates > 0 && raids.newTeammates < raids.teammates && (
          <>
            , <span className="text-white">{count(raids.newTeammates)}</span>{' '}
            for the first time
          </>
        )}
        , mostly in{' '}
        <span className="text-white">{gameCase(raids.byRaid[0].name)}</span>. It
        paid{' '}
        <span className="text-osrs-gold">
          {count(raids.clanPoints)} clan {plural(raids.clanPoints, 'point')}
        </span>
        . <ClanRank rank={rank} by="team raids" />
      </Say>
    </Scene>
  );
}
