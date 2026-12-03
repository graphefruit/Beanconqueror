import { IGrindScale, IMillEvent } from '../../../interfaces/mill/iMill';
import {
  brewSeconds,
  lastSeparation,
  millEventsOf,
  millGrindStats,
  ratingDisplay,
  scaleReader,
  startOfDay,
} from '../grind-stats';

const CLICKS: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };
const RED_CLIX: IGrindScale = {
  kind: 'clicks',
  step: 1,
  min: 0,
  max: 80,
  rc: true,
};

/** Unix seconds of a local time, so the specs hold in any time zone. */
const local = (...parts: [number, number, number, number?, number?, number?]) =>
  new Date(
    parts[0],
    parts[1] - 1,
    parts[2],
    parts[3] ?? 0,
    parts[4] ?? 0,
    parts[5] ?? 0,
  ).getTime() / 1000;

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

function mill(scale: IGrindScale | undefined, events: IMillEvent[] = []) {
  return { config: { uuid: 'c40' }, grind_scale: scale, events };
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

describe('millEventsOf and lastSeparation', () => {
  it('keeps the valid events, oldest first, and leaves broken ones out', () => {
    const events = [
      { id: 'b', kind: 'burrs', at: 20 },
      { id: 'a', kind: 'zero', at: 10 },
      null,
      { id: 'c', kind: 'cleaning', at: 30 },
      { kind: 'zero', at: 40 },
      { id: 'd', kind: 'scale', at: Number.NaN },
      'x',
    ];

    expect(millEventsOf({ events }).map((event) => event.id)).toEqual([
      'a',
      'b',
    ]);
    expect(lastSeparation({ events })?.id).toBe('b');
  });

  it('has no events for a grinder without a list', () => {
    for (const events of [undefined, null, {}, 'x']) {
      expect(millEventsOf({ events })).toEqual([]);
      expect(lastSeparation({ events })).toBeUndefined();
    }
  });
});

describe('startOfDay', () => {
  it('starts a hand-entered event at 00:00 local time of its day', () => {
    expect(startOfDay('2026-10-12')).toBe(local(2026, 10, 12));
    expect(startOfDay('2026-03-29')).toBe(local(2026, 3, 29));
  });

  it('has no start for a day that does not exist', () => {
    for (const day of [
      '2026-02-30',
      '2026-13-01',
      '12.10.2026',
      '',
      '2026-1-2',
    ]) {
      expect(startOfDay(day)).withContext(day).toBeUndefined();
    }
  });
});

describe('scaleReader', () => {
  it('reads a brew before a scale change in the old scale', () => {
    const changed = local(2026, 10, 12, 9, 30);
    const scaleAt = scaleReader(
      mill(RED_CLIX, [
        { id: 'e', kind: 'scale', at: changed, old_scale: CLICKS },
      ]),
    );

    expect(scaleAt(changed - 1)).toEqual({ ...CLICKS, rc: false });
    expect(scaleAt(changed)).toEqual(RED_CLIX);
  });

  it('reads each period in the scale it had through several changes', () => {
    const scaleAt = scaleReader(
      mill(RED_CLIX, [
        { id: 'e2', kind: 'scale', at: 200, old_scale: CLICKS },
        { id: 'e1', kind: 'scale', at: 100 },
      ]),
    );

    expect(scaleAt(50)).toEqual({ kind: 'text' });
    expect(scaleAt(150)).toEqual({ ...CLICKS, rc: false });
    expect(scaleAt(250)).toEqual(RED_CLIX);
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

    expect(stats.since).toBeUndefined();
    expect(stats.rows.map((row) => [row.bean, row.preparation])).toEqual([
      ['guji', 'v60'],
      ['guji', 'aeropress'],
    ]);
    const v60 = stats.rows[0].since;
    expect([
      v60.brews,
      v60.fitting,
      v60.min,
      v60.max,
      v60.mostFrequent,
    ]).toEqual([5, 4, 22, 25, 24]);
    expect(v60.best?.rating).toBe(4.5);
    expect(v60.best?.grind).toBe(24);
    expect(stats.rows[0].before.brews).toBe(0);
  });

  it('takes the newer of two settings used equally often', () => {
    const brews = [
      brew({ at: 1, grind: '24' }),
      brew({ at: 2, grind: '23' }),
      brew({ at: 4, grind: '24' }),
      brew({ at: 3, grind: '23' }),
    ];

    expect(millGrindStats(brews, mill(CLICKS)).rows[0].since.mostFrequent).toBe(
      24,
    );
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
    expect(stats.rows[0].since.best?.grind).toBe(21);
  });

  it('has no best brew without a trophy or a rating', () => {
    const stats = millGrindStats([brew({ at: 1, grind: '24' })], mill(CLICKS));

    expect(stats.bestBrews).toEqual([]);
    expect(stats.rows[0].since.best).toBeUndefined();
  });

  it('counts only the brews since the last event, the older ones apart', () => {
    const burrs = local(2026, 10, 12, 9, 30);
    const grinder = mill(CLICKS, [
      { id: 'z', kind: 'zero', at: burrs - 1000 },
      { id: 'b', kind: 'burrs', at: burrs },
    ]);
    const brews = [
      brew({ at: burrs - 1, grind: '30', rating: 5 }),
      brew({ at: burrs, grind: '24', rating: 3 }),
      brew({ at: burrs + 60, grind: '25' }),
      brew({ at: burrs - 2, grind: '28', bean: 'kiambu' }),
    ];

    const stats = millGrindStats(brews, grinder);

    expect(stats.since?.id).toBe('b');
    expect(stats.rows.map((row) => row.bean)).toEqual(['guji', 'kiambu']);
    expect([
      stats.rows[0].since.brews,
      stats.rows[0].since.min,
      stats.rows[0].since.max,
    ]).toEqual([2, 24, 25]);
    expect([stats.rows[0].before.brews, stats.rows[0].before.max]).toEqual([
      1, 30,
    ]);
    expect(stats.rows[1].since.brews).toBe(0);
    expect(stats.bestBrews.map((best) => best.grind)).toEqual([24]);
  });

  it('starts a hand-entered event at 00:00 of its day', () => {
    const grinder = mill(CLICKS, [
      { id: 'z', kind: 'zero', at: startOfDay('2026-10-12') },
    ]);
    const brews = [
      brew({ at: local(2026, 10, 11, 23, 59, 59), grind: '30' }),
      brew({ at: local(2026, 10, 12), grind: '24' }),
    ];

    const row = millGrindStats(brews, grinder).rows[0];

    expect([row.since.min, row.before.min]).toEqual([24, 30]);
  });

  it('reads the brews before a scale change in the old scale', () => {
    const changed = local(2026, 11, 1);
    const grinder = mill(RED_CLIX, [
      { id: 's', kind: 'scale', at: changed, old_scale: CLICKS },
    ]);
    const brews = [
      brew({ at: changed - 60, grind: '24' }),
      brew({ at: changed - 30, grind: '60' }),
      brew({ at: changed, grind: '60' }),
    ];

    const row = millGrindStats(brews, grinder).rows[0];

    expect([row.before.brews, row.before.fitting, row.before.max]).toEqual([
      2, 1, 24,
    ]);
    expect([row.since.fitting, row.since.max]).toEqual([1, 60]);
  });

  it('reads nothing as a setting of a grinder without a scale', () => {
    const row = millGrindStats([brew({ at: 1, grind: '24' })], mill(undefined))
      .rows[0];

    expect([
      row.since.brews,
      row.since.fitting,
      row.since.mostFrequent,
    ]).toEqual([1, 0, undefined]);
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
    expect(stats.rows[0].since.mostFrequent).toBe(24);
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
    const grinder = mill(CLICKS, [
      { id: 's', kind: 'scale', at: 1_600_900_000, old_scale: CLICKS },
    ]);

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
