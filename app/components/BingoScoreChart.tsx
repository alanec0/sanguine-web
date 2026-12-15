import { Box, Flex, Text } from '@radix-ui/themes';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CHART_GRID,
  CHART_SURFACE,
  CHART_TICK,
} from '~/components/EngagementCharts';
import { TeamToken, useTeamImages } from '~/components/TeamToken';
import type { IScoreRow } from '~/utils/bingo-stats';
import { useLocalDayjs } from '~/utils/dayjs';
import { isPixelArt } from '~/utils/bingo-teams';
import { godSymbolSrc } from '~/utils/tile-race-teams';
import { timeTicks } from '~/utils/time-ticks';

interface IChartTeam {
  teamId: string;
  name: string;
  color: string;
}

interface IBingoScoreChartProps {
  /** Every team's score at each moment any of them changed, oldest first */
  rows: IScoreRow[];
  teams: IChartTeam[];
}

const PAWN = 16;

/**
 * The race so far: one stepped line per team, since a score jumps when a drop is
 * approved and holds until the next. A line ends in its team's picture or pawn, so
 * no line is known by its colour alone; hovering reads every team's score at that
 * moment.
 */
export function BingoScoreChart({ rows, teams }: IBingoScoreChartProps) {
  const day = useLocalDayjs();
  const images = useTeamImages();
  const pawnSrc = (team: IChartTeam) =>
    images[team.teamId] ?? godSymbolSrc(team.color);
  const first = rows[0].at;
  const last = rows[rows.length - 1];
  const axis = timeTicks(first, last.at, day);
  // Teams level at the end would hide each other's pawns: they queue up instead
  const pawnShift = (teamId: string) =>
    teams
      .slice(
        0,
        teams.findIndex(team => team.teamId === teamId),
      )
      .filter(team => last.scores[team.teamId] === last.scores[teamId]).length *
    (PAWN + 2);

  return (
    <Box mt="3">
      <Flex gap="4" wrap="wrap" mb="2">
        {teams.map(team => (
          <Flex key={team.teamId} align="center" gap="2">
            <TeamToken
              name={team.name}
              color={team.color}
              size="sm"
              teamId={team.teamId}
            />
            <Text size="2" className="text-gray-300">
              {team.name}
            </Text>
          </Flex>
        ))}
      </Flex>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart
          data={rows}
          margin={{ top: 12, right: PAWN, bottom: 0, left: 0 }}
        >
          <CartesianGrid
            horizontal
            vertical={false}
            stroke={CHART_GRID}
            strokeWidth={1}
          />
          <XAxis
            dataKey="at"
            type="number"
            scale="time"
            domain={[first, last.at]}
            ticks={axis.ticks}
            tickFormatter={(at: number) => day(at).format(axis.format)}
            tick={CHART_TICK}
            axisLine={false}
            tickLine={false}
            minTickGap={32}
          />
          <YAxis
            allowDecimals={false}
            tick={CHART_TICK}
            axisLine={false}
            tickLine={false}
            width={36}
          />
          <Tooltip
            cursor={{ stroke: '#4B5563', strokeWidth: 1 }}
            content={({ active, label }) => {
              const row = rows.find(other => other.at === label);
              return active && row ? (
                <Box className="rounded-sm border border-gray-700 bg-[#1a1a1e] px-2 py-1 text-sm">
                  <Text as="div" size="2" className="text-gray-400">
                    {day(row.at).format('MMM D, h:mm A')}
                  </Text>
                  {[...teams]
                    .sort((a, b) => row.scores[b.teamId] - row.scores[a.teamId])
                    .map(team => (
                      <Flex key={team.teamId} gap="2" align="center">
                        <span
                          className="h-0.5 w-3 shrink-0"
                          style={{ backgroundColor: team.color }}
                        />
                        <span className="tabular-nums text-gray-100">
                          {row.scores[team.teamId]}
                        </span>
                        <span className="text-gray-400">{team.name}</span>
                      </Flex>
                    ))}
                </Box>
              ) : null;
            }}
          />
          {teams.map(team => (
            <Line
              key={team.teamId}
              type="stepAfter"
              dataKey={(row: IScoreRow) => row.scores[team.teamId]}
              name={team.name}
              stroke={team.color}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              isAnimationActive={false}
              activeDot={{ r: 4, stroke: CHART_SURFACE, strokeWidth: 2 }}
              dot={({ cx, cy, index }) =>
                index === rows.length - 1 && cx != null && cy != null ? (
                  <image
                    key={team.teamId}
                    href={pawnSrc(team)}
                    x={cx - PAWN / 2 - pawnShift(team.teamId)}
                    y={cy - PAWN / 2}
                    width={PAWN}
                    height={PAWN}
                    style={
                      isPixelArt(pawnSrc(team))
                        ? { imageRendering: 'pixelated' }
                        : undefined
                    }
                  />
                ) : (
                  <g key={index} />
                )
              }
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </Box>
  );
}
