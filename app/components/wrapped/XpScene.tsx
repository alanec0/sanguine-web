import {
  getCompetitionImageUrl,
  humanizeMetric,
} from '~/utils/competition-images';
import { formatGp as compact } from '~/utils/slayer';
import { formatCount as count } from '~/utils/stats-format';
import type { IWrappedMember, IWrappedRank } from '~/utils/wrapped.server';
import { Tiles } from './backdrops';
import {
  Bars,
  ClanRank,
  Figure,
  Say,
  skillIconClass,
  Tally,
  type IBar,
} from './parts';
import { Scene, type ISceneNav } from './Stage';

interface IXpSceneProps {
  nav: ISceneNav;
  xp: NonNullable<IWrappedMember['xp']>;
  rank?: IWrappedRank;
}

type Skills = NonNullable<IWrappedMember['xp']>['skills'];

/** A skill's experience as the scene's bars; the clan's story draws the same. */
export const skillBars = (skills: Skills): IBar[] =>
  skills.map(({ metric, xp }) => ({
    label: humanizeMetric(metric),
    value: xp,
    imageSrc: getCompetitionImageUrl(metric),
    imageClassName: skillIconClass,
  }));

/** Experience gained over the year, and the skills most of it went into. */
export function XpScene({ nav, xp, rank }: IXpSceneProps) {
  const [most] = xp.skills;
  return (
    <Scene
      nav={nav}
      backdrop={
        <Tiles
          src={getCompetitionImageUrl(most.metric)}
          size={50}
          className="opacity-15"
        />
      }
    >
      <Figure caption={`${count(xp.total)} experience gained`}>
        <Tally value={xp.total} format={compact} />
      </Figure>
      <Bars bars={skillBars(xp.skills)} />
      <Say>
        Your most trained skill was{' '}
        <span className="text-white">{humanizeMetric(most.metric)}</span>.{' '}
        <ClanRank rank={rank} by="total experience" />
      </Say>
    </Scene>
  );
}
