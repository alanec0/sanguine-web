import { getBossImageUrl } from '~/utils/competition-images';
import { formatCount as count, plural } from '~/utils/stats-format';
import type { IWrappedDrops } from '~/utils/wrapped.server';
import { Art, Bars, Say, slamClass } from './parts';
import { Scene, type ISceneNav } from './Stage';

interface IBossesSceneProps {
  nav: ISceneNav;
  bosses: IWrappedDrops['bosses'];
}

/** The boss whose drops earned the most drop points, over the next few. */
export function BossesScene({ nav, bosses }: IBossesSceneProps) {
  const [top, ...rest] = bosses;
  return (
    <Scene nav={nav}>
      <div className="text-center">
        <Art
          src={getBossImageUrl(top.bossName)}
          className={`mx-auto h-40 w-40 object-contain ${slamClass}`}
        />
        <p className="mt-3 text-4xl leading-tight text-white sm:text-5xl">
          {top.bossName}
        </p>
      </div>
      <Say>
        The boss that earned you the most drop points:{' '}
        <span className="text-white">{count(top.points)}</span> from{' '}
        <span className="text-white">{count(top.count)}</span>{' '}
        {plural(top.count, 'drop')}
        {top.gp > 0 && (
          <>
            {' '}
            worth <span className="text-osrs-gold">{count(top.gp)} coins</span>
          </>
        )}
        .
      </Say>
      {rest.length > 0 && (
        <Bars
          bars={rest.map(boss => ({
            label: boss.bossName,
            value: boss.points,
            imageSrc: getBossImageUrl(boss.bossName),
          }))}
        />
      )}
    </Scene>
  );
}
