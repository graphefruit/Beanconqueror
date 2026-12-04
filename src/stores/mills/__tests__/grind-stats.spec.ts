import { IGrindScale } from '../../../interfaces/mill/iMill';
import { brewSeconds, millGrindStats, ratingDisplay } from '../grind-stats';

const CLICKS: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };
let counter = 0;
function brew(fields: {
  at: number;
  grind?: unknown;
  bean?: string;
  prep?: string;
  rating?: number;
  trophy?: boolean;
  mill?: string;
}): Record<string, unknown> {
  counter++;
  return {
    config: { uuid: `b${counter}`, unix_timestamp: fields.at },
    grind_size: fields.grind ?? '',
    bean: fields.bean ?? 'guji',
    method_of_preparation: fields.prep ?? 'v60',
    mill: fields.mill ?? 'c40',
    rating: fields.rating ?? 0,
    best_brew: fields.trophy ?? false,
  };
}

function mill(scale: IGrindScale | undefined) {
  return { config: { uuid: 'c40' }, grind_scale: scale };
}

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

describe('brewSeconds', () => {
  it('reads unix seconds, old milliseconds and a missing time', () => {
    expect(brewSeconds({ config: { unix_timestamp: 1_700_000_000 } })).toBe(
      1_700_000_000,
    );
    expect(brewSeconds({ config: { unix_timestamp: 1_700_000_000_123 } })).toBe(
      1_700_000_000,
    );
    expect(brewSeconds({ config: {} })).toBe(0);
    expect(brewSeconds({ config: null })).toBe(0);
    expect(brewSeconds({})).toBe(0);
    expect(brewSeconds({ config: { unix_timestamp: '1' } })).toBe(0);
  });
});

describe('millGrindStats', () => {
  it('sums up each bean and preparation: range, most used setting and best brew', () => {
    const brews = [
      brew({ at: 1, grind: '22' }),
      brew({ at: 2, grind: '25', rating: 4 }),
      brew({ at: 3, grind: '24' }),
      brew({ at: 4, grind: '24', rating: 4.5 }),
      brew({ at: 5, grind: '24 fein' }),
      brew({ at: 6, grind: '18', prep: 'aeropress' }),
    ];

    const stats = millGrindStats(deepFreeze(brews), mill(CLICKS));

    expect(stats.rows.map((row) => [row.bean, row.preparation])).toEqual([
      ['guji', 'v60'],
      ['guji', 'aeropress'],
    ]);
    const v60 = stats.rows[0];
    expect([
      v60.brews,
      v60.fitting,
      v60.min,
      v60.max,
      v60.mostFrequent,
    ]).toEqual([5, 4, 22, 25, 24]);
    expect(v60.best?.rating).toBe(4.5);
    expect(v60.best?.grind).toBe(24);
  });

  it('takes the newer of two settings used equally often', () => {
    const brews = [
      brew({ at: 1, grind: '24' }),
      brew({ at: 2, grind: '23' }),
      brew({ at: 4, grind: '24' }),
      brew({ at: 3, grind: '23' }),
    ];

    expect(millGrindStats(brews, mill(CLICKS)).rows[0].mostFrequent).toBe(24);
  });

  it('ranks the trophy first, then the rating, then the newest brew', () => {
    const brews = [
      brew({ at: 1, grind: '20', rating: 5 }),
      brew({ at: 2, grind: '21', rating: 3, trophy: true }),
      brew({ at: 3, grind: '22', rating: 4 }),
      brew({ at: 4, grind: '23', rating: 5 }),
      brew({ at: 5, grind: '24' }),
    ];

    const stats = millGrindStats(brews, mill(CLICKS));

    expect(stats.bestBrews.map((best) => best.grind)).toEqual([21, 23, 20]);
    expect(stats.rows[0].best?.grind).toBe(21);
  });

  it('has no best brew without a trophy or a rating', () => {
    const stats = millGrindStats([brew({ at: 1, grind: '24' })], mill(CLICKS));

    expect(stats.bestBrews).toEqual([]);
    expect(stats.rows[0].best).toBeUndefined();
  });

  it('reads nothing as a setting of a grinder without a scale', () => {
    const row = millGrindStats([brew({ at: 1, grind: '24' })], mill(undefined))
      .rows[0];

    expect([row.brews, row.fitting, row.mostFrequent]).toEqual([
      1,
      0,
      undefined,
    ]);
  });

  it('skips the brews of other grinders and damaged entries', () => {
    const brews: unknown[] = [
      brew({ at: 1, grind: '24', mill: 'niche' }),
      null,
      'x',
      { mill: 'c40', grind_size: { a: 1 }, rating: 'x', config: null },
      brew({ at: 2, grind: 24 }),
    ];

    const stats = millGrindStats(brews, mill(CLICKS));

    expect(stats.rows.length).toBe(2);
    expect(stats.rows[0].mostFrequent).toBe(24);
    expect(stats.rows[1]).toEqual(
      jasmine.objectContaining({ bean: '', preparation: '' }),
    );
  });

  it('sums up 30,000 brews within a fixed time budget', () => {
    const brews = Array.from({ length: 30_000 }, (_, i) =>
      brew({
        at: 1_600_000_000 + i * 60,
        grind: String(10 + (i % 25)),
        bean: `bean${i % 300}`,
        prep: `prep${i % 6}`,
        rating: i % 5,
      }),
    );
    const grinder = mill(CLICKS);

    const started = performance.now();
    const stats = millGrindStats(brews, grinder);
    const took = performance.now() - started;

    expect(stats.rows.length).toBe(300);
    expect(took).toBeLessThan(250);
  });
});

describe('ratingDisplay', () => {
  it('shows up to 5 as stars with the number and above as points with a bar', () => {
    expect(ratingDisplay(4.5, 5)).toEqual({
      kind: 'stars',
      value: 4.5,
      max: 5,
    });
    expect(ratingDisplay(3, 3)).toEqual({ kind: 'stars', value: 3, max: 3 });
    expect(ratingDisplay(82, 100)).toEqual({
      kind: 'points',
      value: 82,
      max: 100,
    });
  });
});
