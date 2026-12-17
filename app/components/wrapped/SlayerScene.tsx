import type { CSSProperties } from 'react';
import { gameCase } from '~/utils/competition-images';
import { getSlayerBossImageUrl, SLAYER_ICON } from '~/utils/slayer';
import { formatCount as count, plural } from '~/utils/stats-format';
import type { IWrappedMember, IWrappedRank } from '~/utils/wrapped.server';
import { Tiles } from './backdrops';
import { Art, Bars, ClanRank, Figure, Say, Tally } from './parts';
import { Scene, type ISceneNav } from './Stage';

interface ISlayerSceneProps {
  nav: ISceneNav;
  slayer: NonNullable<IWrappedMember['slayer']>;
  rank?: IWrappedRank;
}

type Bosses = ISlayerSceneProps['slayer']['bosses'];

/** How many times the wheel's bosses go past before it stops. */
const TURNS = 3;
const WINDOW_PX = 96;

/** The wheel: the member's bosses run past a window until it stops on the one they finished most. */
function Wheel({ bosses }: { bosses: Bosses }) {
  const strip = [
    ...Array.from({ length: TURNS }, () => bosses).flat(),
    bosses[0],
  ];
  const stops = strip.length - 1;
  return (
    <div className="box-content h-24 w-24 shrink-0 overflow-hidden border-2 border-sanguine-red">
      <div
        className="animate-reel motion-reduce:animate-none"
        style={
          {
            '--reel-end': `-${stops * WINDOW_PX}px`,
            animationTimingFunction: `steps(${stops + 1}, jump-none)`,
          } as CSSProperties
        }
      >
        {strip.map((boss, index) => (
          <div key={index} className="h-24 w-24 p-2">
            <Art
              src={getSlayerBossImageUrl(boss.metric, boss.name)}
              className="h-full w-full object-contain"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Sanguine Slayer: tasks finished, and the bosses they were finished on. */
export function SlayerScene({ nav, slayer, rank }: ISlayerSceneProps) {
  return (
    <Scene
      nav={nav}
      backdrop={<Tiles src={SLAYER_ICON} size={50} className="opacity-10" />}
    >
      {/* Side by side where there is room, so the scene stands no taller than the others */}
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:justify-center sm:gap-10">
        {slayer.bosses.length > 1 && <Wheel bosses={slayer.bosses} />}
        <Figure
          caption={`Sanguine Slayer ${plural(slayer.completed, 'task')} completed`}
        >
          <Tally value={slayer.completed} />
        </Figure>
      </div>
      <Bars
        bars={slayer.bosses
          .filter(boss => boss.completed > 0)
          .map(boss => ({
            label: gameCase(boss.name),
            value: boss.completed,
            imageSrc: getSlayerBossImageUrl(boss.metric, boss.name),
          }))}
      />
      <Say>
        You were given{' '}
        <span className="text-white">{count(slayer.assigned)}</span>{' '}
        {plural(slayer.assigned, 'task')}
        {slayer.rerolls > 0 && (
          <>
            {' '}
            and skipped{' '}
            <span className="text-white">{count(slayer.rerolls)}</span>
          </>
        )}
        . <ClanRank rank={rank} by="tasks completed" />
      </Say>
    </Scene>
  );
}
