import moment from 'moment';

import { RoastRow } from '../../../stores/roasts/roast-history-rules';
import { roastRowText, RoastRowWords } from '../roast-row-texts';

const TEXTS: Record<string, string> = {
  ROAST_ROW_PORTIONS_OTHER: '{{count}} portions',
  ROAST_ROW_SAY_PORTIONS_OTHER: 'frozen in {{count}} portions',
  ROAST_ROW_SAY_GREEN: '{{grams}} grams of green coffee',
  ROAST_ROW_SAY_NO_GREEN: 'green bean weight not recorded',
  ROAST_ROW_SAY_ROASTED: '{{grams}} grams roasted',
  ROAST_ROW_SAY_NO_ROASTED: 'roasted weight not recorded',
  ROAST_ROW_SAY_LOSS: 'weight loss {{percent}} percent',
};

const words: RoastRowWords = {
  t: (key, params) =>
    (TEXTS[key] ?? key).replace(
      /\{\{(\w+)\}\}/g,
      (_, name: string) => `${params?.[name] as string | number}`,
    ),
  language: 'en',
  formats: { date: 'MMM D', withYear: 'MMM D, YYYY' },
  now: moment('2026-12-17T12:00:00'),
  greenBeanName: (uuid) => (uuid === 'kenya' ? 'Kenya Kiambu' : ''),
  machineName: (uuid) => (uuid === 'nano' ? 'Kaffelogic Nano 7' : ''),
};

const row = (fields: Partial<RoastRow> = {}): RoastRow => ({
  date: '2026-12-12T10:00:00',
  green: 250,
  roasted: 212,
  loss: 15.2,
  greenBean: 'kenya',
  machine: 'nano',
  portions: 1,
  bean: { config: { uuid: 'b1', unix_timestamp: 1 } },
  ...fields,
});

describe('roastRowText', () => {
  let before = '';
  beforeEach(() => {
    before = moment.locale();
    moment.locale('en');
  });
  afterEach(() => moment.locale(before));

  it('names the machine at the end of the line at a green bean', () => {
    const text = roastRowText(row(), 'green', words);

    expect(text.title).toBe('');
    expect(text.parts).toEqual([
      'Dec 12',
      '250\u00a0g → 212\u00a0g',
      '15.2\u00a0%',
      'Kaffelogic Nano 7',
    ]);
    // The machine is quieter than date, weights and loss.
    expect(text.quietFrom).toBe(3);
    expect(text.said).toBe(
      'December 12, 250 grams of green coffee, 212 grams roasted, weight loss 15.2 percent, Kaffelogic Nano 7',
    );
    expect(text.key).toBe('b1');
  });

  it('puts the green bean above the line at a machine, and says it first', () => {
    const text = roastRowText(row({ portions: 3 }), 'machine', words);

    expect(text.title).toBe('Kenya Kiambu');
    expect(text.parts).toEqual([
      'Dec 12',
      '250\u00a0g → 212\u00a0g',
      '15.2\u00a0%',
      '3 portions',
    ]);
    expect(text.quietFrom).toBe(3);
    expect(text.said).toBe(
      'Kenya Kiambu, December 12, 250 grams of green coffee, 212 grams roasted, weight loss 15.2 percent, frozen in 3 portions',
    );
  });

  it('writes "? g" for a weight not recorded and leaves out the loss', () => {
    const text = roastRowText(
      row({ green: null, loss: null, machine: 'deleted' }),
      'green',
      words,
    );

    expect(text.parts).toEqual(['Dec 12', '?\u00a0g → 212\u00a0g']);
    expect(text.quietFrom).toBe(2);
    expect(text.said).toBe(
      'December 12, green bean weight not recorded, 212 grams roasted',
    );
  });

  it('leaves out the date of a roast without one', () => {
    const text = roastRowText(row({ date: '' }), 'green', words);

    expect(text.parts).toEqual([
      '250\u00a0g → 212\u00a0g',
      '15.2\u00a0%',
      'Kaffelogic Nano 7',
    ]);
    // Still only the machine is quieter.
    expect(text.quietFrom).toBe(2);
    expect(text.said).toBe(
      '250 grams of green coffee, 212 grams roasted, weight loss 15.2 percent, Kaffelogic Nano 7',
    );
  });

  it('leaves no title for a green bean no longer stored', () => {
    expect(
      roastRowText(row({ greenBean: 'gone' }), 'machine', words).title,
    ).toBe('');
  });

  it('says a roasted weight not recorded', () => {
    expect(
      roastRowText(row({ roasted: null, loss: null }), 'green', words).said,
    ).toContain('roasted weight not recorded');
  });
});
