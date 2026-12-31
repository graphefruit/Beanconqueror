import { IGrindScale } from '../../../interfaces/mill/iMill';
import { buildEquipmentUsage } from '../../brews/brew-usage.store';
import { burrUses } from '../burr-rules';
import { millGrindStats } from '../grind-stats';
import { lastEnteredGrind } from '../last-grind';
import { millCardFacts } from '../mill-card-rules';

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
  burr?: string;
}): Record<string, unknown> {
  counter++;
  return {
    ...(fields.burr ? { mill_burr: fields.burr } : {}),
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
  return { config: { uuid: 'c40', unix_timestamp: 1 }, grind_scale: scale };
}

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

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

    // The one brewed last first, not the one with the most brews.
    expect(stats.rows.map((row) => [row.bean, row.preparation])).toEqual([
      ['guji', 'aeropress'],
      ['guji', 'v60'],
    ]);
    const v60 = stats.rows[1];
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

  it('orders rows brewed at the same time by brews, then as stored', () => {
    const rows = millGrindStats(
      [
        brew({ at: 5, bean: 'a' }),
        brew({ at: 5, bean: 'b' }),
        brew({ at: 5, bean: 'c' }),
        brew({ at: 1, bean: 'c' }),
        brew({ at: 6_000_000_000_000, bean: 'ms' }),
        brew({ at: 6_100_000_000, bean: 'latest' }),
      ],
      mill(CLICKS),
    ).rows;
    expect(rows.map((row) => row.bean)).toEqual([
      'latest',
      'ms',
      'c',
      'a',
      'b',
    ]);
  });

  it('gives the grind size entered last, and the last brew apart from it', () => {
    const [row] = millGrindStats(
      [
        { ...brew({ at: 3, grind: '14' }), mill_speed: 900 },
        brew({ at: 3, grind: '15' }),
        brew({ at: 1, grind: '16' }),
        brew({ at: 5, grind: '' }),
        brew({ at: 4, grind: '0' }),
      ],
      mill(CLICKS),
    ).rows;
    expect(row.last).toEqual({ text: '14', at: 3, speed: 900, grind: 14 });
    expect(row.lastAt).toBe(5);
    expect(row.brews).toBe(5);
  });

  it('keeps a last grind size as text, and has none where none was entered', () => {
    const rows = millGrindStats(
      [
        brew({ at: 2, grind: '24 fein' }),
        brew({ at: 1, grind: '24' }),
        brew({ at: 1, bean: 'kenia' }),
      ],
      mill(CLICKS),
    ).rows;
    expect(rows[0].last?.text).toBe('24 fein');
    expect(rows[0].last?.grind).toBeUndefined();
    expect(rows[1].last).toBeUndefined();
  });

  it('agrees with the card of the grinder on the last grind size', () => {
    const brews = [
      brew({ at: 1_500_000_000_000, grind: '20', bean: 'old' }),
      brew({ at: 1_600_000_000, grind: '14' }),
      brew({ at: 1_700_000_000, grind: '', bean: 'kenia' }),
    ];
    const grinder = mill(CLICKS);
    const latest = millGrindStats(brews, grinder)
      .rows.map((row) => row.last)
      .filter((last) => last !== undefined)
      .sort((a, b) => b.at - a.at)[0];
    expect(latest.text).toBe('14');
    expect(lastEnteredGrind(brews)?.text).toBe('14');
    expect(
      millCardFacts(
        grinder as Parameters<typeof millCardFacts>[0],
        buildEquipmentUsage(brews, 'mill').get('c40'),
        () => brews,
        'en',
      ).lastGrind,
    ).toBe('14');
  });

  it('agrees with each burrs of the grinder on their last grind size', () => {
    const df64 = {
      ...mill(CLICKS),
      burrs: ['c40', 'ssp'].map((uuid, index) => ({
        config: { uuid, unix_timestamp: index + 1 },
        name: uuid,
        archived: false,
      })),
    };
    const brews = [
      brew({ at: 1, grind: '20' }),
      { ...brew({ at: 5, grind: '22', bean: 'kenia' }), mill_speed: 900 },
      brew({ at: 9, grind: '', bean: 'kenia' }),
      brew({ at: 3, grind: '30', burr: 'ssp' }),
      brew({ at: 4, grind: '31', burr: 'ssp', prep: 'aeropress' }),
      brew({ at: 8, grind: '0', burr: 'ssp' }),
    ];
    const uses = burrUses(brews, df64);
    const { rows } = millGrindStats(brews, df64);
    const latest = ['c40', 'ssp'].map(
      (uuid) =>
        rows
          .filter((row) => row.burr === uuid)
          .map((row) => row.last)
          .filter((last) => last !== undefined)
          .sort((a, b) => b.at - a.at)[0],
    );

    expect(latest.map((last) => [last.text, last.speed])).toEqual([
      ['22', 900],
      ['31', undefined],
    ]);
    expect(
      ['c40', 'ssp'].map((uuid) => [
        uses.get(uuid)?.lastGrind,
        uses.get(uuid)?.lastSpeed,
      ]),
    ).toEqual(latest.map((last) => [last.text, last.speed]));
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

  it('names bean and preparation of each best brew, also of one not the best of its row', () => {
    const brews = [
      brew({ at: 1, grind: '20', rating: 5 }),
      brew({ at: 2, grind: '21', rating: 4 }),
      brew({ at: 3, grind: '22', rating: 3, bean: 'kenia', prep: 'aero' }),
    ];

    const stats = millGrindStats(brews, mill(CLICKS));

    expect(
      stats.bestBrews.map((best) => [best.bean, best.preparation]),
    ).toEqual([
      ['guji', 'v60'],
      ['guji', 'v60'],
      ['kenia', 'aero'],
    ]);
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
    expect(stats.rows[0].last?.grind).toBe(24);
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

  it('sums up each burrs apart in the scale of the grinder, never across burrs', () => {
    const MICRON: IGrindScale = { kind: 'micron', step: 10, min: 0, max: 1000 };
    const df64 = {
      config: { uuid: 'c40', unix_timestamp: 1 },
      grind_scale: CLICKS,
      burrs: [
        {
          config: { uuid: 'c40', unix_timestamp: 1 },
          name: 'Original',
          archived: false,
        },
        // Burrs of a test build still carry a scale of their own.
        {
          config: { uuid: 'ssp', unix_timestamp: 2 },
          name: 'SSP',
          archived: true,
          grind_scale: MICRON,
        },
      ],
    };
    const stats = millGrindStats(
      [
        brew({ at: 1, grind: '24' }),
        brew({ at: 2, grind: '250', burr: 'ssp' }),
        brew({ at: 3, grind: '30', burr: 'ssp' }),
        brew({ at: 4, grind: '26', burr: 'gone' }),
      ],
      df64,
    );

    expect(
      stats.rows.map((row) => [row.burr, row.brews, row.min, row.max]),
    ).toEqual([
      ['c40', 2, 24, 26],
      ['ssp', 2, 30, 30],
    ]);
  });
});
