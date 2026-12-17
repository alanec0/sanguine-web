import { readFile } from 'node:fs/promises';
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import { formatCount } from '~/utils/stats-format';
import type { IWrappedMember } from '~/utils/wrapped.server';
import { wrappedRank, wrappedTotals } from '~/utils/wrapped-totals';

// The size chat apps ask of a link's picture; the member page's meta says the same
const CARD_WIDTH = 1200;
const CARD_HEIGHT = 630;

// tailwind.config.ts: sanguine-red, sanguine-bright, osrs-gold
const RED = '#BB2C23';
const BRIGHT = '#E2564A';
const GOLD = '#D9A13C';
// The welcome screen's stone, behind the rank icon: the Grandmaster icon is black
const STONE = '#1F1616';
const STONE_EDGE = '#5A2620';
const FRAME = 6;

const pngDataUri = async (file: string) =>
  `data:image/png;base64,${(await readFile(file)).toString('base64')}`;

const font = readFile('public/fonts/RuneScape-UF.woff');
const scythe = pngDataUri('public/sanguine_icon_small.png');

const rankIcons = new Map<string, Promise<string>>();
/** Read once a rank, not once a member. */
const rankIconOf = (icon: string) => {
  const read = rankIcons.get(icon) ?? pngDataUri(`public${icon}`);
  rankIcons.set(icon, read);
  return read;
};

interface ICard {
  year: number;
  name: string;
  member: IWrappedMember;
}

export const renderCard = async ({ year, name, member }: ICard) => {
  const rank = wrappedRank(member);
  const rankIcon = await rankIconOf(rank.icon);
  const totals = wrappedTotals(member);

  const svg = await satori(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        padding: FRAME,
        backgroundColor: RED,
      }}
    >
      <div
        style={{
          width: CARD_WIDTH - 2 * FRAME,
          height: CARD_HEIGHT - 2 * FRAME,
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: '#000',
          color: '#fff',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            padding: '14px 28px',
            borderBottom: `${FRAME}px solid ${RED}`,
            fontSize: 40,
            color: '#d1d5db',
          }}
        >
          <img src={await scythe} width={48} height={48} alt="" />
          Sanguine Wrapped {year}
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 32,
            padding: '36px 56px 28px',
          }}
        >
          <img
            src={rankIcon}
            width={130}
            height={130}
            alt=""
            style={{
              padding: 8,
              backgroundColor: STONE,
              border: `2px solid ${STONE_EDGE}`,
            }}
          />
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 96, lineHeight: 1, color: BRIGHT }}>
              {name}
            </div>
            <div style={{ fontSize: 40, color: '#9ca3af' }}>
              {rank.title}, {year} in Sanguine
            </div>
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            columnGap: 64,
            margin: '0 56px',
            paddingTop: 20,
            borderTop: `4px solid ${RED}`,
            fontSize: 44,
          }}
        >
          {totals.map(({ value, label, gold }) => (
            <div
              key={label}
              style={{
                width: 506,
                display: 'flex',
                justifyContent: 'space-between',
                padding: '6px 0',
              }}
            >
              <span style={{ color: '#d1d5db' }}>
                {label.replace(/^./, first => first.toUpperCase())}
              </span>
              <span style={{ color: gold ? GOLD : '#fff' }}>
                {formatCount(value)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>,
    {
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      fonts: [
        { name: 'RuneScape', data: await font, weight: 400, style: 'normal' },
      ],
    },
  );

  // Nearest-neighbour scaling keeps the 13px rank icons as pixels
  return new Resvg(svg, { imageRendering: 1 }).render().asPng();
};
