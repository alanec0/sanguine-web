import { useEffect, useRef, useState } from 'react';
import * as Toast from '@radix-ui/react-toast';
import { TeamToken } from '~/components/TeamToken';
import { newBingoDrops } from '~/utils/bingo-view';
import { personNameClass } from '~/utils/styles';

/** How long the notice stays up; hovering or focusing it holds it */
const SHOWN_MS = 12_000;
/** A refresh after a long time away can bring many: name this many, count the rest */
const MAX_NAMED = 3;

interface IToastTeam {
  teamId: string;
  name: string;
  drops: {
    tileIndex: number;
    item: string | null;
    approvedAt: string;
    submittedBy: string | null;
    submittedByGuest: boolean;
  }[];
}

interface IFreshDrop {
  team: IToastTeam;
  drop: IToastTeam['drops'][number];
}

interface IBingoDropToastProps {
  teams: IToastTeam[];
  tiles: { name: string }[];
  colorByTeamId: Record<string, string>;
}

/**
 * Says which drops a refresh of the bingo page brought in, in the corner of the
 * screen. It compares each new set of teams with the one before, so the drops
 * already there when the page opened are never announced. Give it the bingo's
 * id as `key`: another bingo starts from scratch.
 */
export function BingoDropToast({
  teams,
  tiles,
  colorByTeamId,
}: IBingoDropToastProps) {
  const seen = useRef(teams);
  const [fresh, setFresh] = useState<IFreshDrop[] | null>(null);
  useEffect(() => {
    const drops = newBingoDrops(seen.current, teams);
    seen.current = teams;
    if (drops.length > 0) {
      setFresh(drops);
    }
  }, [teams]);

  const newest = fresh?.[0];
  return (
    <Toast.Provider duration={SHOWN_MS} label="Bingo update">
      {fresh && newest && (
        <Toast.Root
          // A later batch replaces this one and starts the clock again
          key={`${newest.team.teamId}-${newest.drop.approvedAt}`}
          onOpenChange={open => !open && setFresh(null)}
          className="m-4 rounded-sm border border-t-2 border-gray-700 border-t-sanguine-red bg-[#111113] px-4 py-3.5"
        >
          <div className="flex items-baseline justify-between gap-3">
            <Toast.Title className="text-lg text-osrs-orange">
              {fresh.length === 1 ? 'New drop' : `${fresh.length} new drops`}
            </Toast.Title>
            <Toast.Close
              aria-label="Dismiss"
              className="px-1 text-lg text-gray-500 hover:text-white"
            >
              ✕
            </Toast.Close>
          </div>
          <Toast.Description asChild>
            <ul className="mt-2 flex flex-col gap-3">
              {fresh.slice(0, MAX_NAMED).map(({ team, drop }) => (
                <li
                  key={`${team.teamId}-${drop.approvedAt}-${drop.item}`}
                  className="flex items-start gap-3"
                >
                  <TeamToken
                    name={team.name}
                    color={colorByTeamId[team.teamId]}
                    teamId={team.teamId}
                  />
                  <span className="min-w-0 text-xl leading-tight text-gray-300">
                    {drop.submittedBy && (
                      <>
                        <span
                          className={personNameClass(drop.submittedByGuest)}
                        >
                          {drop.submittedBy}
                        </span>{' '}
                        got{' '}
                      </>
                    )}
                    <span className="text-white">
                      {drop.item ?? (drop.submittedBy ? 'a drop' : 'A drop')}
                    </span>{' '}
                    for <span className="text-gray-100">{team.name}</span>
                    <span className="mt-0.5 block text-base text-gray-500">
                      {tiles[drop.tileIndex]?.name ||
                        `Tile ${drop.tileIndex + 1}`}
                    </span>
                  </span>
                </li>
              ))}
              {fresh.length > MAX_NAMED && (
                <li className="text-base text-gray-500">
                  and {fresh.length - MAX_NAMED} more
                </li>
              )}
            </ul>
          </Toast.Description>
        </Toast.Root>
      )}
      <Toast.Viewport className="fixed bottom-0 right-0 z-50 m-0 w-full list-none p-0 outline-none sm:w-[30rem]" />
    </Toast.Provider>
  );
}
