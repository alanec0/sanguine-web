import { humanizeMetric } from '~/utils/competition-images';
import { formatCount as count } from '~/utils/stats-format';
import type { IWrappedDrops, IWrappedExtras } from '~/utils/wrapped.server';
import { Tiles } from './backdrops';
import { Title } from './parts';
import { Scene, type ISceneNav } from './Stage';

interface IAlsoRow {
  label: string;
  value: string;
}

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const MINIGAME_LABELS: Record<string, string> = {
  last_man_standing: 'Last Man Standing score',
  soul_wars_zeal: 'Soul Wars zeal',
  guardians_of_the_rift: 'Rifts closed',
  colosseum_glory: 'Colosseum glory',
};

const MOST_ROWS = 8;
/** Fewer rows than this is not worth a scene. */
export const FEWEST_ALSO_ROWS = 3;
/** With fewer drops than this, the weekday most of them came on says nothing. */
const WEEKDAY_DROPS = 5;

const row = (label: string, value = 0): IAlsoRow[] =>
  value > 0 ? [{ label, value: count(value) }] : [];

const weekdayRow = (drops?: IWrappedDrops): IAlsoRow[] =>
  drops && drops.count >= WEEKDAY_DROPS
    ? [{ label: 'Most drops came on a', value: WEEKDAYS[drops.weekday] }]
    : [];

const gainRows = (extras?: IWrappedExtras): IAlsoRow[] =>
  extras
    ? [
        ...row('Clue scrolls completed', extras.clues),
        ...row('Levels gained', extras.levels),
        ...row('Efficient hours bossed', extras.ehb),
        ...row('Efficient hours skilled', extras.ehp),
        ...extras.minigames.flatMap(({ metric, gained }) =>
          row(MINIGAME_LABELS[metric] ?? humanizeMetric(metric), gained),
        ),
      ]
    : [];

/** A member's smaller numbers of the year. One that was nothing is left out. */
export const memberAlsoRows = (
  extras?: IWrappedExtras,
  drops?: IWrappedDrops,
): IAlsoRow[] =>
  [
    ...row('Bosses new to your hiscores', extras?.newBosses),
    ...row(
      'Days in a row with a drop',
      drops && drops.streak > 1 ? drops.streak : 0,
    ),
    ...weekdayRow(drops),
    ...gainRows(extras),
  ].slice(0, MOST_ROWS);

/** The same rows, for the clan's story. */
export const clanAlsoRows = (
  extras?: IWrappedExtras,
  drops?: IWrappedDrops,
): IAlsoRow[] => [...weekdayRow(drops), ...gainRows(extras)];

interface IAlsoSceneProps {
  nav: ISceneNav;
  year: number;
  rows: IAlsoRow[];
}

/** The numbers too small for a scene of their own, listed together. */
export function AlsoScene({ nav, year, rows }: IAlsoSceneProps) {
  return (
    <Scene nav={nav} backdrop={<Tiles />}>
      <Title className="text-center">Also in {year}</Title>
      <ul className="mx-auto w-full max-w-lg text-xl">
        {rows.map(({ label, value }, index) => (
          <li
            key={label}
            className="flex animate-appear justify-between gap-4 border-b border-white/10 py-2 motion-reduce:animate-none"
            style={{ animationDelay: `${400 + index * 120}ms` }}
          >
            <span className="text-gray-200">{label}</span>
            <span className="whitespace-nowrap text-white">{value}</span>
          </li>
        ))}
      </ul>
    </Scene>
  );
}
