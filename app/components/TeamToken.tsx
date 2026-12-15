import { createContext, useContext } from 'react';
import { isPixelArt } from '~/utils/bingo-teams';
import { GOD_BY_COLOR } from '~/utils/tile-race-teams';

const TeamImages = createContext<Record<string, string>>({});

/** What stands for each team, by team id (`bingoTeamImages`), for every token below. */
export const TeamImagesProvider = TeamImages.Provider;
export const useTeamImages = () => useContext(TeamImages);

interface ITeamTokenProps {
  name: string;
  color: string;
  size?: 'sm' | 'md';
  /** Names the team to a `TeamImagesProvider` above, whose image is then shown */
  teamId?: string;
}

/**
 * Square game-pawn marker framed in the team's accent color. Inside it: the
 * image a provider gives for the team (its own picture, on a bingo), else the
 * god symbol paired with the color (TEAM_IDENTITIES), else the team initial.
 */
export function TeamToken({
  name,
  color,
  size = 'md',
  teamId,
}: ITeamTokenProps) {
  const god = GOD_BY_COLOR[color];
  const image =
    useTeamImages()[teamId ?? ''] ?? (god && `/god-symbols/${god}.png`);
  const sizeClass =
    size === 'sm'
      ? 'h-5 w-5 text-[11px] sm:h-6 sm:w-6 sm:text-xs'
      : 'h-6 w-6 text-xs sm:h-8 sm:w-8 sm:text-sm';
  return (
    <span
      title={name}
      className={`flex shrink-0 items-center justify-center rounded-sm border-2 bg-[#111113] p-0.5 font-bold text-gray-100 ${sizeClass}`}
      style={{ borderColor: color }}
    >
      {image ? (
        <img
          src={image}
          alt=""
          className={`h-full w-full object-contain ${isPixelArt(image) ? '[image-rendering:pixelated]' : ''}`}
        />
      ) : (
        name.charAt(0)
      )}
    </span>
  );
}
