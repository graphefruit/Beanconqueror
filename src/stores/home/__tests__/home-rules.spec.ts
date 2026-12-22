import moment from 'moment';

import 'moment/locale/de';

import {
  almostEmptyBeans,
  homeStock,
  missingSetup,
  repeatRows,
  repeatWhen,
  sinceLast,
  sinceText,
} from '../home-rules';

function bean(
  uuid: string,
  weight: number,
  fields: {
    name?: string;
    finished?: boolean;
    frozenDate?: string;
    unfrozenDate?: string;
  } = {},
) {
  return {
    name: uuid,
    finished: false,
    frozenDate: '',
    unfrozenDate: '',
    ...fields,
    weight,
    config: { uuid },
  };
}

function brew(uuid: string, at: number, fields: Record<string, unknown> = {}) {
  return { config: { uuid, unix_timestamp: at }, ...fields };
}

describe('repeatRows', () => {
  const beans = new Map([
    ['open', bean('open', 250, { name: 'Guji' })],
    ['gone', bean('gone', 250, { name: 'Kiambu', finished: true })],
    ['ice', bean('ice', 250, { name: 'Decaf', frozenDate: '2026-12-01' })],
  ]);

  it('lists the newest brew of each open method, brewed with last first', () => {
    const newest = new Map([
      ['v60', brew('a', 100, { bean: 'open' })],
      ['aero', brew('b', 300, { bean: 'open' })],
      ['old', brew('c', 500, { bean: 'open' })],
      ['esp', brew('d', 200, { bean: 'open' })],
    ]);

    const rows = repeatRows(
      newest,
      new Set(['v60', 'aero', 'esp']),
      beans,
      false,
    );

    expect(rows.map((row) => row.brew.config)).toEqual([
      { uuid: 'b', unix_timestamp: 300 },
      { uuid: 'd', unix_timestamp: 200 },
      { uuid: 'a', unix_timestamp: 100 },
    ]);
    expect(rows[0].archived).toEqual([]);
    expect(rows[0].frozen).toEqual([]);
  });

  it('names an archived bean, and a frozen one only where beans freeze', () => {
    const newest = new Map([
      ['v60', brew('a', 100, { bean: 'gone' })],
      ['esp', brew('b', 50, { bean: 'ice' })],
      [
        'aero',
        brew('c', 20, {
          bean: 'gone',
          grind_weight: 19,
          bean_parts: [
            { bean: 'gone', grind_weight: 9 },
            { bean: 'open', grind_weight: 9 },
            { bean: 'missing', grind_weight: 1 },
          ],
        }),
      ],
    ]);
    const methods = new Set(['v60', 'esp', 'aero']);

    const freezing = repeatRows(newest, methods, beans, true);
    const notFreezing = repeatRows(newest, methods, beans, false);

    expect(freezing.map((row) => row.archived)).toEqual([
      ['Kiambu'],
      [],
      ['Kiambu'],
    ]);
    expect(freezing.map((row) => row.frozen)).toEqual([[], ['Decaf'], []]);
    expect(notFreezing[1].frozen).toEqual([]);
  });
});

describe('almostEmptyBeans', () => {
  it('keeps the open beans with a quarter or less, the least grams first', () => {
    const beans = [
      bean('half', 250),
      bean('quarter', 200),
      bean('few', 250, { name: 'b' }),
      bean('few2', 1000, { name: 'a' }),
      bean('empty', 250),
      bean('archived', 250, { finished: true }),
      bean('frozen', 250, { frozenDate: '2026-12-01' }),
      bean('nothing', 0),
    ];
    const usage = new Map([
      ['half', { grams: 125 }],
      ['quarter', { grams: 150 }],
      ['few', { grams: 230 }],
      ['few2', { grams: 980 }],
      ['empty', { grams: 300 }],
      ['archived', { grams: 240 }],
      ['frozen', { grams: 240 }],
      ['nothing', { grams: 10 }],
    ]);

    expect(
      almostEmptyBeans(beans, usage).map((entry) => entry.config.uuid),
    ).toEqual(['empty', 'few2', 'few', 'quarter']);
  });
});

describe('homeStock', () => {
  it('counts the open beans and their rest, the frozen rest apart, never below 0', () => {
    const beans = [
      bean('a', 250),
      bean('b', 1000),
      bean('none', 0),
      bean('over', 100),
      bean('ice', 500, { frozenDate: '2026-01-01' }),
      bean('ice-over', 100, { frozenDate: '2026-01-01' }),
      bean('thawed', 200, {
        frozenDate: '2026-01-01',
        unfrozenDate: '2026-02-01',
      }),
      bean('old', 300, { finished: true }),
      bean('old-ice', 300, { finished: true, frozenDate: '2026-01-01' }),
    ];
    const usage = new Map([
      ['a', { grams: 50 }],
      ['over', { grams: 150 }],
      ['ice', { grams: 20 }],
      ['ice-over', { grams: 200 }],
      ['thawed', { grams: 100 }],
    ]);

    expect(homeStock(beans, usage)).toEqual({
      beans: 5,
      grams: 200 + 1000 + 100,
      frozenGrams: 480,
    });
  });
});

describe('sinceLast', () => {
  const now = 1_800_000_000;

  it('takes days, then hours, then minutes', () => {
    expect(sinceLast(now - 3 * 86_400 - 5, now)).toEqual({
      amount: 3,
      unit: 'day',
    });
    expect(sinceLast(now - 86_399, now)).toEqual({ amount: 23, unit: 'hour' });
    expect(sinceLast(now - 3_600, now)).toEqual({ amount: 1, unit: 'hour' });
    expect(sinceLast(now - 3_599, now)).toEqual({ amount: 59, unit: 'minute' });
  });

  it('counts calendar days across a change to summer time', () => {
    const after = new Date(2026, 2, 30, 12).getTime() / 1000;
    const before = new Date(2026, 2, 28, 12).getTime() / 1000;

    expect(sinceLast(before, after)).toEqual({ amount: 2, unit: 'day' });
  });

  it('counts a brew dated ahead as now, and nothing without a brew', () => {
    expect(sinceLast(now + 600, now)).toEqual({ amount: 0, unit: 'minute' });
    expect(sinceLast(undefined, now)).toBeUndefined();
  });
});

describe('sinceText', () => {
  it('is short to show and long to say, in the app language', () => {
    expect(sinceText({ amount: 1, unit: 'hour' }, 'de')).toEqual({
      shown: 'vor 1 Std.',
      said: 'vor 1 Stunde',
    });
    expect(sinceText({ amount: 3, unit: 'day' }, 'en').said).toBe('3 days ago');
    expect(sinceText({ amount: 2, unit: 'minute' }, 'zh_TW').shown).toContain(
      '2',
    );
  });
});

describe('missingSetup', () => {
  it('names the steps without an entry, in their order', () => {
    expect(
      missingSetup({ bean: false, preparation: false, mill: false }),
    ).toEqual(['bean', 'preparation', 'mill']);
    expect(
      missingSetup({ bean: true, preparation: true, mill: false }),
    ).toEqual(['mill']);
    expect(missingSetup({ bean: true, preparation: true, mill: true })).toEqual(
      [],
    );
  });
});

describe('repeatWhen', () => {
  let locale: string;
  const now = moment('2026-12-17T14:40:00');
  const unix = (day: string) => moment(day).unix();
  const formats = { date: 'D.\u00a0MMM', withYear: 'D.\u00a0MMM YYYY' };
  const t = (key: string) =>
    ({ TODAY: 'Heute', YESTERDAY: 'Gestern' })[key] ?? key;

  beforeAll(() => {
    locale = moment.locale();
    moment.locale('de');
  });
  afterAll(() => moment.locale(locale));

  it('names today and yesterday, else the short day, with the time', () => {
    expect(
      repeatWhen(unix('2026-12-17T13:40'), formats, t, 'de', now).shown,
    ).toBe('Heute 13:40');
    expect(
      repeatWhen(unix('2026-12-16T08:15'), formats, t, 'de', now).shown,
    ).toBe('Gestern 08:15');
    expect(repeatWhen(unix('2026-12-13T09:30'), formats, t, 'de', now)).toEqual(
      { shown: '13.\u00a0Dez. 09:30', said: '13.\u00a0Dezember 09:30' },
    );
  });

  it('adds the year only outside the year of now', () => {
    expect(
      repeatWhen(unix('2025-11-18T08:00'), formats, t, 'de', now).shown,
    ).toBe('18.\u00a0Nov. 2025 08:00');
  });
});
