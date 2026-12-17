import { ordinal } from '~/utils/bounty';
import { formatCount as count, plural } from '~/utils/stats-format';
import type { IWrappedMember } from '~/utils/wrapped.server';
import { Figure, placeClass, Say, slamClass, Tally } from './parts';
import { Scene, type ISceneNav } from './Stage';

type TeamEvent = NonNullable<IWrappedMember['teamEvents']>[number];

/** A team with no place did not finish, and sorts after every team that did. */
const placeOf = (event: TeamEvent) => event.place ?? Number.POSITIVE_INFINITY;

interface ITeamEventsSceneProps {
  nav: ISceneNav;
  events: TeamEvent[];
}

/** The bingos and tile races the member played: their best finish, the team, and their part. */
export function TeamEventsScene({ nav, events }: ITeamEventsSceneProps) {
  const [lead, ...others] = [...events].sort(
    (a, b) => placeOf(a) - placeOf(b) || b.endsAt.localeCompare(a.endsAt),
  );

  return (
    <Scene nav={nav} field="blood">
      {lead.place ? (
        <Figure
          caption={`of ${count(lead.of)} teams in ${lead.name}`}
          className={`${placeClass(lead.place)} ${slamClass}`}
        >
          {ordinal(lead.place)}
        </Figure>
      ) : (
        <Figure
          caption={`${plural(lead.teamDrops, 'drop')} your team sent in during ${lead.name}`}
        >
          <Tally value={lead.teamDrops} />
        </Figure>
      )}
      <div className="mx-auto w-full max-w-sm text-center">
        <p className="text-lg text-white/60">With</p>
        <p
          className={`break-words text-4xl leading-tight text-sanguine-bright sm:text-5xl ${slamClass}`}
        >
          {lead.team}
        </p>
        {others.length > 0 && (
          <ul className="mt-3 text-left text-xl">
            {others.map(event => (
              <li
                key={`${event.name}:${event.endsAt}`}
                className="flex justify-between gap-3 py-0.5"
              >
                <span className="truncate text-gray-200">{event.name}</span>
                <span className="whitespace-nowrap text-white/60">
                  {event.place ? (
                    <>
                      <span className={placeClass(event.place)}>
                        {ordinal(event.place)}
                      </span>{' '}
                      of {count(event.of)}
                    </>
                  ) : (
                    event.team
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {lead.drops > 0 && (
        <Say>
          {lead.place ? (
            <>
              You sent in{' '}
              <span className="text-white">{count(lead.drops)}</span> of your
              team&apos;s{' '}
              <span className="text-white">{count(lead.teamDrops)}</span>{' '}
              approved {plural(lead.teamDrops, 'drop')}.
            </>
          ) : (
            <>
              <span className="text-white">{count(lead.drops)}</span> of them{' '}
              {lead.drops === 1 ? 'was' : 'were'} yours.
            </>
          )}
        </Say>
      )}
    </Scene>
  );
}
