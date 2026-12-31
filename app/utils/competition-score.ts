// What a competition's event page ranks on. WOM's own total for a multi-metric
// competition adds the metrics as they are, so one counted in kills swamps the
// ones counted in hours; an override names the metrics that make up the score.

import { getMetricType, humanizeMetric } from './competition-images';
import { listOf } from './stats-format';

export interface ICompetitionScoreOverride {
  /** What the total is called on the page, in place of "Score" */
  label: string;
  /** WOM metric names whose gains add up to the total */
  metrics: readonly string[];
}

export const sumGained = (
  gainedByMetric: Record<string, number>,
  metrics: readonly string[],
): number =>
  metrics.reduce((sum, metric) => sum + (gainedByMetric[metric] ?? 0), 0);

export const competitionScore = (
  womTotal: number,
  gainedByMetric: Record<string, number>,
  override: ICompetitionScoreOverride | undefined,
): number =>
  override ? sumGained(gainedByMetric, override.metrics) : womTotal;

/** The competition's metrics an override leaves out of the total, in WOM's order */
export const uncountedMetrics = (
  compMetrics: readonly { metric: string }[],
  override: ICompetitionScoreOverride,
): string[] =>
  compMetrics
    .map(({ metric }) => metric)
    .filter(metric => !override.metrics.includes(metric));

/**
 * The metrics that get a column of their own beside the total, in WOM's
 * order. A total made of one metric is that metric's column already, so it is
 * not shown twice.
 */
export const metricsBesideScore = (
  compMetrics: readonly { metric: string }[],
  override: ICompetitionScoreOverride | undefined,
): string[] =>
  compMetrics
    .map(({ metric }) => metric)
    .filter(
      metric =>
        !(override?.metrics.length === 1 && override.metrics[0] === metric),
    );

interface IRaid {
  /** What the clan calls the raid, since a full name does not fit a score column */
  short: string;
  /** The metric of its harder mode, which WOM counts apart */
  harderMode?: string;
  /** How a drop names the raid, written as a metric, when that differs from WOM's name */
  dropSlug?: string;
}

/** The raids, by the metric of the normal mode */
const RAIDS: Record<string, IRaid> = {
  theatre_of_blood: { short: 'ToB', harderMode: 'theatre_of_blood_hard_mode' },
  chambers_of_xeric: {
    short: 'CoX',
    harderMode: 'chambers_of_xeric_challenge_mode',
  },
  tombs_of_amascut: { short: 'ToA', harderMode: 'tombs_of_amascut_expert' },
  // A drop names this raid without its "The"
  the_fractured_archive: { short: 'TFA', dropSlug: 'fractured_archive' },
};

const RAID_OF_HARDER_MODE: Record<string, string> = Object.fromEntries(
  Object.entries(RAIDS).flatMap(([raid, { harderMode }]) =>
    harderMode ? [[harderMode, raid]] : [],
  ),
);

/** The raid a harder mode belongs to. Any other metric comes back as it is. */
const raidOf = (metric: string): string =>
  RAID_OF_HARDER_MODE[metric] ?? metric;

const isRaid = (metric: string): boolean => raidOf(metric) in RAIDS;

/** What the page shows as one metric: a single metric, or the modes of a raid added up. */
export interface IMetricGroup {
  /** The metric, or the raid when the group is several of its modes */
  key: string;
  /** The column heading: the raid's short name, or the full name when it has none */
  label: string;
  /** The name in full */
  name: string;
  metrics: readonly string[];
}

/**
 * The metrics in WOM's order, with the modes of one raid put together: a
 * competition on every mode of four raids reads as four raids, not seven
 * metrics. A harder mode listed without the normal mode keeps its own name.
 */
export const groupRaidModes = (metrics: readonly string[]): IMetricGroup[] =>
  [...new Set(metrics.map(raidOf))].map(raid => {
    const modes = metrics.filter(metric => raidOf(metric) === raid);
    const key = modes.length > 1 ? raid : modes[0];
    const name = humanizeMetric(key);
    return { key, label: RAIDS[key]?.short ?? name, name, metrics: modes };
  });

/**
 * What the total of a multi-metric competition is called. WOM's own total is
 * a plain sum, so it is a number of kills when every metric is a raid. Any
 * other mix may add kills to hours or xp, so it is only called a "Score".
 */
export const scoreLabel = (
  compMetrics: readonly { metric: string }[],
  override: ICompetitionScoreOverride | undefined,
): string =>
  override?.label ??
  (compMetrics.every(({ metric }) => isRaid(metric))
    ? getMetricType(compMetrics[0].metric)
    : 'Score');

/**
 * Whether a drop from `bossSlug` (the drop's boss, written as a metric)
 * counts toward `metric`. A raid counts in any mode, as it does for the
 * bot: the drop names its raid's mode only some of the time, and not the
 * way WOM does ("tombs_of_amascut_expert_mode" for `tombs_of_amascut_expert`).
 */
export const isDropOf = (metric: string, bossSlug: string): boolean => {
  const raid = raidOf(metric);
  return (
    metric === bossSlug ||
    (isRaid(metric) && bossSlug.startsWith(RAIDS[raid].dropSlug ?? raid))
  );
};

/**
 * One line saying what an overridden total is made of and which of the
 * competition's metrics sit beside it uncounted.
 */
export const describeScore = (
  compMetrics: readonly { metric: string }[],
  override: ICompetitionScoreOverride,
): string => {
  const counted = override.metrics.map(humanizeMetric);
  const uncounted = uncountedMetrics(compMetrics, override).map(humanizeMetric);
  return [
    counted.length === 1
      ? `Ranked on ${counted[0]}.`
      : `${override.label} is ${counted.join(' + ')}.`,
    ...(uncounted.length > 0
      ? [
          `${listOf(uncounted)} ${
            uncounted.length === 1
              ? 'is tracked but does'
              : 'are tracked but do'
          } not count.`,
        ]
      : []),
  ].join(' ');
};
