import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { fetchRankImage } from '~/utils/clan-ranks';
import { formatCount as count, plural } from '~/utils/stats-format';
import { Tiles } from './backdrops';
import { spriteClass, Title } from './parts';
import { Scene, type ISceneNav } from './Stage';

export interface IFinderMember {
  discordId: string;
  nickname: string;
  /** Their rank by drop points. */
  rank: string;
}

/** The name typed, in the address of a finder sent with scripts off: the loader answers it. */
export const FIND_PARAM = 'name';

/** The matches the scene has room for. */
const SHOWN = 6;

/** Members whose name holds what was typed, those it begins with first. */
export const findMembers = <T extends Pick<IFinderMember, 'nickname'>>(
  members: T[],
  search: string,
): T[] => {
  const typed = search.trim().toLowerCase();
  const begins = (member: T) => member.nickname.toLowerCase().startsWith(typed);
  return typed
    ? members
        .filter(member => member.nickname.toLowerCase().includes(typed))
        .sort((a, b) => Number(begins(b)) - Number(begins(a)))
    : [];
};

interface IFinderSceneProps {
  nav: ISceneNav;
  year: number;
  /** Every member with a year, by name. */
  members: IFinderMember[];
  published: boolean;
}

/** Where the clan's story ends: the way to a member's own, by typing their name. */
export function FinderScene({
  nav,
  year,
  members,
  published,
}: IFinderSceneProps) {
  const [search, setSearch] = useState('');
  const navigate = useNavigate();
  const found = findMembers(members, search);
  const yearOf = ({ discordId }: IFinderMember) =>
    `/wrapped/${year}/${discordId}`;
  const more = found.length - SHOWN;

  return (
    <Scene nav={nav} backdrop={<Tiles />}>
      <div className="text-center">
        <Title>Find your year</Title>
        <p className="mt-1 text-xl text-white/60">
          <span className="text-white">{count(members.length)}</span>{' '}
          {plural(members.length, 'member')}{' '}
          {members.length === 1 ? 'has' : 'have'} one.
          {!published && (
            <span className="text-osrs-orange">
              {' '}
              Hidden: only staff can see this until it is published.
            </span>
          )}
        </p>
      </div>
      <form
        action={`/wrapped/${year}`}
        className="mx-auto w-full max-w-sm"
        onSubmit={event => {
          event.preventDefault();
          if (found[0]) {
            navigate(yearOf(found[0]));
          }
        }}
      >
        <input
          type="search"
          name={FIND_PARAM}
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="Type a name"
          aria-label="Member's name"
          autoComplete="off"
          className="w-full rounded-none border-2 border-sanguine-red bg-black px-3 py-2 text-xl text-white outline-none placeholder:text-white/40 focus:border-sanguine-bright"
        />
      </form>
      {/* As tall as a full list, so the box above stays where it is while names come and go */}
      <ul className="mx-auto min-h-[17.5rem] w-full max-w-sm text-xl">
        {found.slice(0, SHOWN).map((member, index) => (
          <li key={member.discordId}>
            <Link
              to={yearOf(member)}
              className={`flex items-center gap-3 px-3 py-1.5 text-sanguine-bright hover:bg-sanguine-red/30 hover:text-white ${index === 0 ? 'bg-sanguine-red/20' : ''}`}
            >
              <img
                src={fetchRankImage(member.rank)}
                alt=""
                className={`h-[26px] w-[26px] shrink-0 ${spriteClass}`}
              />
              <span className="min-w-0 flex-1 truncate">{member.nickname}</span>
              {index === 0 && (
                <span className="hidden text-base text-white/50 sm:inline">
                  Enter
                </span>
              )}
            </Link>
          </li>
        ))}
        {more > 0 && (
          <li className="px-3 py-1.5 text-white/50">and {count(more)} more</li>
        )}
        {search.trim() && found.length === 0 && (
          <li className="px-3 py-1.5 text-white/50">
            Nothing interesting happens.
          </li>
        )}
      </ul>
    </Scene>
  );
}
