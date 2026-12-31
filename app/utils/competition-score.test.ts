import { describe, expect, it } from 'vitest';
import {
  competitionScore,
  describeScore,
  groupRaidModes,
  isDropOf,
  metricsBesideScore,
  scoreLabel,
  sumGained,
  uncountedMetrics,
} from './competition-score';

const HOURS = { label: 'Hours', metrics: ['ehb', 'ehp'] };
const EHB_ONLY = { label: 'EHB', metrics: ['ehb'] };

describe('competitionScore', () => {
  it("keeps WOM's total when the competition has no override", () => {
    expect(
      competitionScore(931.5, { brutus: 922, ehb: 9.495 }, undefined),
    ).toBe(931.5);
  });

  it('adds only the metrics the override names', () => {
    expect(
      competitionScore(931.5, { brutus: 922, ehp: 0.005, ehb: 9.495 }, HOURS),
    ).toBeCloseTo(9.5);
  });

  it('counts a metric the participant has no gain on as zero', () => {
    expect(competitionScore(244, { brutus: 244, ehb: 4.926 }, HOURS)).toBe(
      4.926,
    );
    expect(competitionScore(0, {}, HOURS)).toBe(0);
  });
});

describe('uncountedMetrics', () => {
  it('lists the metrics left out of the total', () => {
    expect(
      uncountedMetrics(
        [{ metric: 'brutus' }, { metric: 'ehp' }, { metric: 'ehb' }],
        HOURS,
      ),
    ).toEqual(['brutus']);
  });

  it('is empty when every metric counts', () => {
    expect(
      uncountedMetrics([{ metric: 'ehp' }, { metric: 'ehb' }], HOURS),
    ).toEqual([]);
  });
});

describe('metricsBesideScore', () => {
  const metrics = [{ metric: 'brutus' }, { metric: 'ehp' }, { metric: 'ehb' }];

  it('shows every metric beside a summed total', () => {
    expect(metricsBesideScore(metrics, HOURS)).toEqual([
      'brutus',
      'ehp',
      'ehb',
    ]);
    expect(metricsBesideScore(metrics, undefined)).toEqual([
      'brutus',
      'ehp',
      'ehb',
    ]);
  });

  it('does not repeat a total that is one metric', () => {
    expect(metricsBesideScore(metrics, EHB_ONLY)).toEqual(['brutus', 'ehp']);
  });
});

describe('describeScore', () => {
  it('names what counts and what does not', () => {
    expect(
      describeScore(
        [{ metric: 'brutus' }, { metric: 'ehp' }, { metric: 'ehb' }],
        HOURS,
      ),
    ).toBe('Hours is EHB + EHP. Brutus is tracked but does not count.');
  });

  it('names the one metric a total is, and everything beside it', () => {
    expect(
      describeScore(
        [{ metric: 'brutus' }, { metric: 'ehp' }, { metric: 'ehb' }],
        EHB_ONLY,
      ),
    ).toBe('Ranked on EHB. Brutus and EHP are tracked but do not count.');
  });

  it('says nothing about uncounted metrics when every one counts', () => {
    expect(describeScore([{ metric: 'ehb' }, { metric: 'ehp' }], HOURS)).toBe(
      'Hours is EHB + EHP.',
    );
  });
});

const LEARNER_METRICS = [
  'theatre_of_blood',
  'theatre_of_blood_hard_mode',
  'chambers_of_xeric',
  'chambers_of_xeric_challenge_mode',
  'tombs_of_amascut',
  'tombs_of_amascut_expert',
  'the_fractured_archive',
];

describe('groupRaidModes', () => {
  it('puts the modes of a raid together, in the order the raids first appear', () => {
    expect(groupRaidModes(LEARNER_METRICS)).toEqual([
      {
        key: 'theatre_of_blood',
        label: 'ToB',
        name: 'Theatre of Blood',
        metrics: ['theatre_of_blood', 'theatre_of_blood_hard_mode'],
      },
      {
        key: 'chambers_of_xeric',
        label: 'CoX',
        name: 'Chambers of Xeric',
        metrics: ['chambers_of_xeric', 'chambers_of_xeric_challenge_mode'],
      },
      {
        key: 'tombs_of_amascut',
        label: 'ToA',
        name: 'Tombs of Amascut',
        metrics: ['tombs_of_amascut', 'tombs_of_amascut_expert'],
      },
      {
        key: 'the_fractured_archive',
        label: 'TFA',
        name: 'The Fractured Archive',
        metrics: ['the_fractured_archive'],
      },
    ]);
  });

  it("keeps a harder mode's name when the normal mode is not listed", () => {
    expect(groupRaidModes(['theatre_of_blood_hard_mode', 'ehb'])).toEqual([
      {
        key: 'theatre_of_blood_hard_mode',
        label: 'Theatre of Blood Hard Mode',
        name: 'Theatre of Blood Hard Mode',
        metrics: ['theatre_of_blood_hard_mode'],
      },
      { key: 'ehb', label: 'EHB', name: 'EHB', metrics: ['ehb'] },
    ]);
  });
});

describe('sumGained', () => {
  it('adds up what was gained in each mode of the raid', () => {
    const [tob] = groupRaidModes(LEARNER_METRICS);
    expect(
      sumGained(
        {
          theatre_of_blood: 2,
          theatre_of_blood_hard_mode: 1,
          tombs_of_amascut: 5,
        },
        tob.metrics,
      ),
    ).toBe(3);
    expect(sumGained({}, tob.metrics)).toBe(0);
  });
});

describe('scoreLabel', () => {
  const of = (metrics: string[]) => metrics.map(metric => ({ metric }));

  it('is kills when every metric is a raid', () => {
    expect(scoreLabel(of(LEARNER_METRICS), undefined)).toBe('Kills');
  });

  it('is a score when a metric is not a raid, since it may be counted in hours or xp', () => {
    expect(scoreLabel(of(['brutus', 'ehp', 'ehb']), undefined)).toBe('Score');
    expect(scoreLabel(of(['theatre_of_blood', 'ehp']), undefined)).toBe(
      'Score',
    );
    expect(scoreLabel(of(['vorkath', 'zulrah']), undefined)).toBe('Score');
  });

  it("is the override's own label when there is one", () => {
    expect(scoreLabel(of(['brutus', 'ehp', 'ehb']), EHB_ONLY)).toBe('EHB');
  });
});

describe('isDropOf', () => {
  it('counts a drop from the boss the metric names', () => {
    expect(isDropOf('vorkath', 'vorkath')).toBe(true);
    expect(isDropOf('vorkath', 'zulrah')).toBe(false);
  });

  it('counts a raid drop in any mode, however the drop names the mode', () => {
    expect(
      isDropOf('tombs_of_amascut_expert', 'tombs_of_amascut_expert_mode'),
    ).toBe(true);
    expect(isDropOf('tombs_of_amascut_expert', 'tombs_of_amascut')).toBe(true);
    expect(isDropOf('theatre_of_blood', 'theatre_of_blood_hard_mode')).toBe(
      true,
    );
    expect(isDropOf('theatre_of_blood', 'chambers_of_xeric')).toBe(false);
  });

  it('counts a drop that names The Fractured Archive without its "The"', () => {
    expect(isDropOf('the_fractured_archive', 'fractured_archive')).toBe(true);
    expect(isDropOf('the_fractured_archive', 'the_fractured_archive')).toBe(
      true,
    );
    expect(isDropOf('theatre_of_blood', 'fractured_archive')).toBe(false);
  });

  it("does not count a boss whose name only starts with the metric's", () => {
    expect(isDropOf('nightmare', 'nightmare_of_ashihama')).toBe(false);
  });
});
