import { toListRows } from '../../brews/brew-list-rules';
import { brewSeconds, enteredGrind, lastEnteredGrind } from '../last-grind';

describe('brewSeconds', () => {
  it('reads unix seconds and a missing time', () => {
    expect(brewSeconds({ config: { unix_timestamp: 1_700_000_000 } })).toBe(
      1_700_000_000,
    );
    expect(brewSeconds({ config: {} })).toBe(0);
    expect(brewSeconds({ config: null })).toBe(0);
    expect(brewSeconds({})).toBe(0);
  });

  it('gives a brew the time it has in the brew list, however it is stored', () => {
    for (const unix_timestamp of [
      1_700_000_000,
      1_700_000_000_123,
      '1700000000',
      'x',
      0,
      null,
    ]) {
      const stored = { config: { uuid: 'b', unix_timestamp } };
      const [inList] = toListRows([stored]);
      expect(brewSeconds(stored))
        .withContext(String(unix_timestamp))
        .toBe(inList.time ?? 0);
    }
  });
});

describe('enteredGrind', () => {
  it('gives the text as stored, a number as text, and nothing for empty and 0', () => {
    expect(enteredGrind({ grind_size: ' 24 fein ' })).toBe(' 24 fein ');
    expect(enteredGrind({ grind_size: 14.5 })).toBe('14.5');
    for (const grind_size of ['', ' ', '0', 0, null, undefined, { a: 1 }]) {
      expect(enteredGrind({ grind_size }))
        .withContext(JSON.stringify(grind_size))
        .toBeUndefined();
    }
    expect(enteredGrind({})).toBeUndefined();
  });
});

describe('lastEnteredGrind', () => {
  const brew = (
    at: unknown,
    grind_size: unknown,
    more: Record<string, unknown> = {},
  ) => ({ config: { unix_timestamp: at }, grind_size, ...more });

  it('takes the latest brew with one, of the same time the one stored first', () => {
    expect(
      lastEnteredGrind([
        brew(10, '13'),
        brew(20, '14.5'),
        brew(20, '15'),
        brew(30, ''),
        brew(40, '0'),
        null,
        'broken',
      ]),
    ).toEqual({ text: '14.5', at: 20 });
  });

  it('compares old times in milliseconds with those in seconds', () => {
    expect(
      lastEnteredGrind([
        brew(1_500_000_000_000, '20'),
        brew(1_600_000_000, '14'),
      ])?.text,
    ).toBe('14');
  });

  it('takes the speed of the same brew, also stored as text, never 0', () => {
    const speed = (mill_speed: unknown) =>
      lastEnteredGrind([
        brew(10, '13', { mill_speed: 700 }),
        brew(20, '14', { mill_speed }),
      ])?.speed;
    expect(speed(900)).toBe(900);
    expect(speed('900')).toBe(900);
    expect(speed(0)).toBeUndefined();
    expect(speed(null)).toBeUndefined();
  });

  it('takes the bean feed of the same brew, never 0', () => {
    const last = (mill_feed: unknown) =>
      lastEnteredGrind([
        brew(10, '13', { mill_feed: 40 }),
        brew(20, '14', { mill_feed }),
      ]);
    expect(last(60)).toEqual({ text: '14', at: 20, feed: 60 });
    expect(last('60')?.feed).toBe(60);
    expect(last(0)).toEqual({ text: '14', at: 20 });
    expect(last(undefined)?.feed).toBeUndefined();
  });

  it('has none without brews or with empty ones only', () => {
    expect(lastEnteredGrind([])).toBeUndefined();
    expect(lastEnteredGrind([brew(1, ''), brew(2, '0')])).toBeUndefined();
  });
});
