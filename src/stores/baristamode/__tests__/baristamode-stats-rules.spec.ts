import moment from 'moment';

import {
  accuracyCounts,
  profileAverages,
  ratioSpan,
  shotTotals,
  StatsShot,
  windowStats,
} from '../baristamode-stats-rules';

function shot(
  at: moment.Moment,
  values: Partial<Omit<StatsShot, 'config'>> = {},
): StatsShot {
  return {
    desired_beverage_quantity: 36,
    brew_beverage_quantity: 36,
    water_volume_intake: 50,
    brew_time: 25,
    pressure_profile: 'P1',
    ...values,
    config: { unix_timestamp: at.unix() },
  };
}

// A Thursday in the middle of a month, at noon.
const NOW = moment('2026-03-12T12:00:00');

describe('shotTotals', () => {
  it('is all zero without shots', () => {
    expect(shotTotals([])).toEqual({
      count: 0,
      averageOffset: 0,
      hitRate: 0,
      waterIntake: 0,
      liquidProduced: 0,
      averageTime: 0,
    });
  });

  it('averages the offset and time and counts shots within 0.5 g as hits', () => {
    const totals = shotTotals([
      shot(NOW, { brew_beverage_quantity: 36.5, brew_time: 20 }),
      shot(NOW, { brew_beverage_quantity: 34, brew_time: 30 }),
      shot(NOW, {
        brew_beverage_quantity: 0,
        desired_beverage_quantity: 0,
        water_volume_intake: undefined,
        brew_time: undefined,
      }),
    ]);

    expect(totals.count).toBe(3);
    expect(totals.averageOffset).toBeCloseTo(2.5 / 3, 10);
    expect(totals.hitRate).toBeCloseTo((2 / 3) * 100, 10);
    expect(totals.waterIntake).toBe(100);
    expect(totals.liquidProduced).toBe(70.5);
    expect(totals.averageTime).toBeCloseTo(50 / 3, 10);
  });
});

describe('accuracyCounts', () => {
  it('sorts the shots into perfect, excellent, good and miss by their offset', () => {
    const offsets = [0, 0.2, 0.3, 0.5, 0.8, 1, 1.1, 5];
    const shots = offsets.map((offset) =>
      shot(NOW, {
        desired_beverage_quantity: 0,
        brew_beverage_quantity: offset,
      }),
    );
    expect(accuracyCounts(shots)).toEqual([2, 2, 2, 2]);
  });

  it('counts a shot without weights as a miss', () => {
    expect(
      accuracyCounts([shot(NOW, { brew_beverage_quantity: undefined })]),
    ).toEqual([0, 0, 0, 1]);
  });
});

describe('profileAverages', () => {
  it('lists P1, P2, P3 and M first and other profiles as they come, without empty ones', () => {
    const averages = profileAverages([
      shot(NOW, { pressure_profile: 'Custom' }),
      shot(NOW, { pressure_profile: 'M' }),
      shot(NOW, { pressure_profile: '' }),
      shot(NOW, { pressure_profile: 'Other' }),
      shot(NOW, { pressure_profile: 'P2' }),
    ]);
    expect(averages.profiles).toEqual(['P2', 'M', 'Custom', 'Other']);
  });

  it('rounds the means to 0.1 and the ratio of all water to all beverage to 0.01', () => {
    const averages = profileAverages([
      shot(NOW, { water_volume_intake: 50, brew_beverage_quantity: 36 }),
      shot(NOW, { water_volume_intake: 51, brew_beverage_quantity: 35 }),
      shot(NOW, {
        pressure_profile: 'M',
        water_volume_intake: 40,
        brew_beverage_quantity: 0,
      }),
    ]);
    expect(averages).toEqual({
      profiles: ['P1', 'M'],
      water: [50.5, 40],
      beverage: [35.5, 0],
      ratio: [1.42, 0],
      span: { kind: 'none' },
    });
  });
});

describe('ratioSpan', () => {
  it('names the profiles with the lowest and the highest ratio, the first of equal ones', () => {
    expect(ratioSpan([1.39, 1.09, 1.5, 1.09, 1.5])).toEqual({
      kind: 'span',
      low: 1,
      high: 2,
    });
  });

  it('leaves profiles without a ratio out of the span', () => {
    expect(ratioSpan([0, 1.39, 1.09])).toEqual({
      kind: 'span',
      low: 2,
      high: 1,
    });
  });

  it('says when every profile has the same ratio', () => {
    expect(ratioSpan([1.39, 1.39])).toEqual({ kind: 'same', ratio: 1.39 });
  });

  it('has no span with fewer than two different ratios among profiles that lack one', () => {
    expect(ratioSpan([0, 0])).toEqual({ kind: 'none' });
    expect(ratioSpan([1.39, 0])).toEqual({ kind: 'none' });
    expect(ratioSpan([1.39, 0, 1.39])).toEqual({ kind: 'none' });
    expect(ratioSpan([])).toEqual({ kind: 'none' });
  });
});

describe('windowStats', () => {
  it('is empty without shots', () => {
    const stats = windowStats([], 'ALL_TIME', NOW.valueOf());
    expect(stats.totals.count).toBe(0);
    expect(stats.accuracy).toEqual([0, 0, 0, 0]);
    expect(stats.timeline).toEqual({ at: [], profiles: [], total: 0 });
    expect(stats.averages.profiles).toEqual([]);
  });

  it('counts the shots of today and charts the last 14 days by day', () => {
    const shots = [
      shot(moment(NOW).startOf('day')),
      shot(moment(NOW).startOf('day').subtract(1, 'second'), {
        pressure_profile: 'M',
      }),
      shot(moment(NOW).subtract(13, 'days').startOf('day')),
      shot(moment(NOW).subtract(14, 'days').endOf('day')),
    ];
    const stats = windowStats(shots, 'DAILY', NOW.valueOf());

    expect(stats.totals.count).toBe(1);
    expect(stats.accuracy).toEqual([1, 0, 0, 0]);
    expect(stats.timeline.at.length).toBe(14);
    expect(stats.timeline.at[0]).toBe(moment('2026-02-27').unix());
    expect(stats.timeline.at[13]).toBe(moment('2026-03-12').unix());
    expect(stats.timeline.total).toBe(3);
    expect(stats.timeline.profiles).toEqual([
      {
        profile: 'P1',
        counts: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
        total: 2,
        top: 0,
      },
      {
        profile: 'M',
        counts: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0],
        total: 1,
        top: 12,
      },
    ]);
    expect(stats.averages.profiles).toEqual(['P1', 'M']);
  });

  it('counts the shots of this week and charts 8 ISO weeks', () => {
    const monday = moment(NOW).startOf('isoWeek');
    const stats = windowStats(
      [
        shot(monday),
        shot(moment(monday).subtract(1, 'minute')),
        shot(moment(monday).subtract(7, 'weeks')),
      ],
      'WEEKLY',
      NOW.valueOf(),
    );

    expect(stats.totals.count).toBe(1);
    expect(stats.timeline.at.map((at) => moment.unix(at).format('WW'))).toEqual(
      ['04', '05', '06', '07', '08', '09', '10', '11'],
    );
    expect(stats.timeline.profiles[0].counts).toEqual([1, 0, 0, 0, 0, 0, 1, 1]);
  });

  it('counts the days of a week across the turn of the year in that week', () => {
    // ISO week 53 of 2026 runs from Monday 28 December to Sunday 3 January.
    const stats = windowStats(
      [
        shot(moment('2026-12-28T09:00:00')),
        shot(moment('2027-01-02T09:00:00')),
      ],
      'WEEKLY',
      moment('2027-01-03T12:00:00').valueOf(),
    );
    expect(moment.unix(stats.timeline.at.at(-1) ?? 0).format('WW')).toBe('53');
    expect(stats.timeline.profiles[0].counts.at(-1)).toBe(2);
    expect(stats.totals.count).toBe(2);
  });

  it('counts the shots of this month and charts 6 months', () => {
    const stats = windowStats(
      [
        shot(moment(NOW).startOf('month')),
        shot(moment(NOW).subtract(5, 'months').startOf('month')),
        shot(moment(NOW).subtract(6, 'months').endOf('month')),
      ],
      'MONTHLY',
      NOW.valueOf(),
    );

    expect(stats.totals.count).toBe(1);
    expect(stats.timeline.at.length).toBe(6);
    expect(stats.timeline.at[0]).toBe(
      moment(NOW).subtract(5, 'months').startOf('month').unix(),
    );
    expect(stats.timeline.profiles[0].counts).toEqual([1, 0, 0, 0, 0, 1]);
    expect(stats.averages.profiles).toEqual(['P1']);
  });

  it('charts all months from the oldest shot and counts every shot', () => {
    const shots = [
      shot(moment(NOW).subtract(18, 'months'), { pressure_profile: 'M' }),
      shot(NOW),
    ];
    const stats = windowStats(shots, 'ALL_TIME', NOW.valueOf());

    expect(stats.totals.count).toBe(2);
    expect(stats.timeline.at.length).toBe(19);
    expect(stats.timeline.at[0]).toBe(
      moment(NOW).subtract(18, 'months').startOf('month').unix(),
    );
    expect(stats.timeline.profiles.map((row) => row.profile)).toEqual([
      'P1',
      'M',
    ]);
    expect(stats.timeline.profiles[0].counts[18]).toBe(1);
    expect(stats.timeline.profiles[1].counts[0]).toBe(1);
  });

  it('leaves a shot dated after now and its profile out of the timeline but not out of the numbers', () => {
    const later = moment(NOW).add(1, 'day');
    const stats = windowStats(
      [shot(later, { pressure_profile: 'M' }), shot(NOW)],
      'DAILY',
      NOW.valueOf(),
    );

    expect(stats.totals.count).toBe(2);
    expect(stats.timeline.profiles.map((row) => row.profile)).toEqual(['P1']);
    expect(stats.timeline.total).toBe(1);
    expect(stats.averages.profiles).toEqual(['P1', 'M']);
  });

  it('has no months when every shot is dated after this month', () => {
    const stats = windowStats(
      [shot(moment(NOW).add(2, 'months'))],
      'ALL_TIME',
      NOW.valueOf(),
    );
    expect(stats.timeline).toEqual({ at: [], profiles: [], total: 0 });
  });
});
