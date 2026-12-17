import { LocalDate } from '~/components/LocalDate';
import { formatCount as count, plural } from '~/utils/stats-format';
import type { IWrappedMember, IWrappedRank } from '~/utils/wrapped.server';
import { Pool } from './backdrops';
import { Art, ClanRank, Figure, Say, Tally } from './parts';
import { Scene, type ISceneNav } from './Stage';

interface IPetsSceneProps {
  nav: ISceneNav;
  pets: NonNullable<IWrappedMember['pets']>;
  rank?: IWrappedRank;
}

/** Up to this many are drawn large, each under its name. */
const FEW = 3;
/**
 * A litter is three rows at most, drawn smaller on the shorter desktop stage: that is what
 * the height holds over a sentence of three lines.
 */
const LITTER_ROWS = 3;
const LITTER_COLUMNS: Record<number, string> = {
  4: 'grid-cols-4',
  5: 'grid-cols-5',
  6: 'grid-cols-6',
};
const arriveClass = 'animate-drop-in motion-reduce:animate-none';

/** The year's pets: a few drawn large with their names, a litter as a grid. */
export function PetsScene({ nav, pets, rank }: IPetsSceneProps) {
  const { named, points } = pets;
  const [newest] = named;
  const across = Math.min(
    6,
    Math.max(4, Math.ceil(named.length / LITTER_ROWS)),
  );
  const litter = named.slice(0, across * LITTER_ROWS);
  const drawn = named.length > FEW ? litter : named;
  // A pet the bot stored without its name is counted and not drawn
  const undrawn = pets.count - drawn.length;

  return (
    <Scene nav={nav} backdrop={<Pool />}>
      <Figure caption={`${plural(pets.count, 'pet')} this year`}>
        <Tally value={pets.count} />
      </Figure>
      <div>
        {named.length > FEW ? (
          <ul
            className={`mx-auto grid w-full max-w-sm gap-2 sm:gap-1 ${LITTER_COLUMNS[across]}`}
          >
            {litter.map((pet, index) => (
              <li
                key={`${pet.itemId}:${pet.at}`}
                className={`flex h-16 items-center justify-center sm:h-14 ${arriveClass}`}
                style={{ animationDelay: `${300 + index * 110}ms` }}
              >
                <Art
                  src={pet.icon}
                  alt={pet.name}
                  className="h-14 w-full object-contain sm:h-12"
                />
              </li>
            ))}
          </ul>
        ) : (
          named.length > 0 && (
            <ul className="flex justify-center gap-4">
              {named.map((pet, index) => (
                <li
                  key={`${pet.itemId}:${pet.at}`}
                  className={`w-28 text-center ${arriveClass}`}
                  style={{ animationDelay: `${300 + index * 300}ms` }}
                >
                  <Art
                    src={pet.icon}
                    className="mx-auto h-24 w-24 object-contain"
                  />
                  <p className="mt-1 text-xl leading-tight text-white">
                    {pet.name}
                  </p>
                  <p className="text-white/60">
                    <LocalDate date={pet.at} format="MMMM" />
                  </p>
                </li>
              ))}
            </ul>
          )
        )}
        {named.length > 0 && undrawn > 0 && (
          <p className="mt-1 text-center text-lg text-white/60">
            and {count(undrawn)} more
          </p>
        )}
      </div>
      <Say>
        {named.length > FEW && (
          <>
            The newest was <span className="text-white">{newest.name}</span>, in{' '}
            <LocalDate date={newest.at} format="MMMM" />.{' '}
          </>
        )}
        {pets.count === 1 ? 'It' : 'They'} earned you{' '}
        <span className="text-white">{count(points)}</span> drop{' '}
        {plural(points, 'point')}. <ClanRank rank={rank} by="pets" />
      </Say>
    </Scene>
  );
}
