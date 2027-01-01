import moment from 'moment';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import type { IGrindScale } from '../../../../interfaces/mill/iMill';
import type { GroundBrew } from '../../../../stores/brews/grind-step-rules';
import { TEXT_SCALE } from '../../../../stores/mills/grind-scale';
import { fileTranslator } from '../../../../test-utils/translator';
import {
  grindHistoryView,
  type GrindHistoryFacts,
  type HistoryWords,
} from '../grind-history-rules';

const NUMBER: IGrindScale = { kind: 'number', step: 0.5, min: 0, max: 50 };
const CLICKS: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };
const TURNS: IGrindScale = { kind: 'turns', turns: 3, numbers: 10, ticks: 10 };
const MICRON: IGrindScale = { kind: 'micron', step: 10, min: 200, max: 900 };
const FIVE = { max: 5, step: 0.5 };

const at = (time: string) => moment(time).unix();
const TODAY = at('2026-12-25T07:42');

const BREW: GroundBrew = {
  brew: 'b1',
  at: TODAY,
  grind: '14.5',
  amount: 36.4,
  unit: 'g',
  seconds: 28,
  milliseconds: 0,
  rating: 4.5,
  best: true,
};

function words(
  grindScale = NUMBER,
  rating = FIVE,
  language: 'de' | 'en' = 'de',
): HistoryWords {
  const t = fileTranslator(language === 'de' ? de : en);
  return {
    field: { t, language, msDigits: 0, grindScale, grindAsNumber: false },
    day: {
      t,
      language,
      formats: { date: 'DD.MM.', withYear: 'DD.MM.YYYY' },
      now: moment('2026-12-25T15:00'),
    },
    rating,
  };
}

describe('the grind sizes of a bean, one brew below the other', () => {
  const view = (facts: Partial<GrindHistoryFacts>, by = words()) =>
    grindHistoryView({ names: [], brews: [], set: '', ...facts }, by);
  const row = (changes: Partial<GroundBrew> = {}, set = '', by = words()) =>
    view({ set }, by).rowOf({ ...BREW, ...changes });

  it('show what each has brought, and say all of it with what a tap does', () => {
    expect(row({}, '14.5')).toEqual({
      brew: 'b1',
      stored: '14.5',
      grind: [{ number: '14,5', unit: '' }],
      isInWords: false,
      result: [
        { number: '36,4', unit: 'g' },
        ' in ',
        { number: '0:28', unit: '' },
      ],
      when: ['Heute', ', ', { number: '07:42', unit: '' }, ' · eingestellt'],
      rating: { text: '4,5', stars: 4.5 },
      isBest: true,
      isSet: true,
      name: 'Mahlgrad 14,5 übernehmen, 36,4 Gramm in 28 Sekunden, Bewertung 4,5 von 5, heute, 07:42, Beste Brühung, eingestellt',
    });
  });

  it('are said in English as well', () => {
    expect(row({ best: false }, '', words(CLICKS, FIVE, 'en')).name).toBe(
      'Use grind setting 14.5, 36.4 grams in 28 seconds, Rating 4.5 of 5, today, 07:42',
    );
  });

  it('have the digits and the unit of their grinder, and a sentence its words', () => {
    const shown = (grind: string, scale: IGrindScale) =>
      row({ grind }, '', words(scale)).grind;

    expect(shown('24', CLICKS)).toEqual([{ number: '24', unit: 'Klicks' }]);
    expect(shown('2.4.7', TURNS)).toEqual([{ number: '2.4.7', unit: '' }]);
    expect(shown('640', MICRON)).toEqual([{ number: '640', unit: 'µm' }]);
    // Written by hand, on a grinder without a scale.
    expect(shown('20 Klicks', TEXT_SCALE)).toEqual([
      { number: '20', unit: 'Klicks' },
    ]);
    const sentence = row({ grind: 'etwas unter 4' }, '', words(TEXT_SCALE));
    expect([sentence.grind, sentence.isInWords]).toEqual([
      'etwas unter 4',
      true,
    ]);
    expect(sentence.name).toContain('Mahlgrad etwas unter 4 übernehmen, ');
  });

  it('show as much of the result as is known', () => {
    const weight = row({ seconds: 0 });
    expect(weight.result).toEqual([{ number: '36,4', unit: 'g' }]);
    expect(weight.name).toContain('übernehmen, 36,4 Gramm, Bewertung');

    const time = row({ amount: 0 });
    expect(time.result).toEqual([{ number: '0:28', unit: '' }]);
    expect(time.name).toContain('übernehmen, 28 Sekunden, Bewertung');

    const none = row({ amount: 0, seconds: 0 });
    expect('result' in none).toBeFalse();
    expect(none.name).toContain('übernehmen, Bewertung');
    expect(row({ unit: 'ml' }).name).toContain('36,4 Milliliter in');
  });

  it('say the day, which leads its line, with the time of the last two', () => {
    const when = (time: string) => row({ at: at(time) }).when;

    expect(when('2026-12-24T15:20')).toEqual([
      'Gestern',
      ', ',
      { number: '15:20', unit: '' },
    ]);
    expect(when('2026-12-20T08:00')).toEqual(['20.12.']);
    expect(row({ at: 0 }).when).toEqual(['Eine frühere Brühung']);
  });

  it('mark the one that is set, however it is written, and none of another grinder', () => {
    expect(row({}, '14,50').isSet).toBeTrue();
    expect(row({}, '14').isSet).toBeFalse();
    expect(row({ grind: '' }, '').isSet).toBeFalse();
    expect(row({}, '14').when.at(-1)).toEqual({ number: '07:42', unit: '' });
  });

  it('have the rating as the user gives it', () => {
    const TEN = { max: 10, step: 1 };
    expect(row({ rating: 8 }, '', words(NUMBER, TEN)).rating).toEqual({
      text: '8/10',
    });
    for (const rating of [0, -1]) {
      const unrated = row({ rating });
      expect('rating' in unrated).toBeFalse();
      expect(unrated.name).toContain('28 Sekunden, heute');
    }
  });

  it('come below what they have in common', () => {
    const names = ['Daterra', 'Niche Zero', '', 'Sanremo YOU'];
    expect(view({ names }).of).toEqual([
      'Daterra',
      'Niche Zero',
      'Sanremo YOU',
    ]);
  });

  it('have those of other burrs in groups of their own, only to read', () => {
    const others = [
      {
        burr: 'nitro',
        name: 'Nitro Blade',
        isInstalled: false,
        isFree: true,
        brews: Array.from({ length: 7 }, () => ({ ...BREW, grind: '21' })),
      },
      {
        burr: 'old',
        name: 'Alt',
        isInstalled: true,
        isFree: false,
        brews: [BREW],
      },
      { burr: 'new', name: 'Neu', isInstalled: false, isFree: true, brews: [] },
    ];
    const burrs = { name: 'Original', isInstalled: true };
    const shown = view({ burrs, others, set: '21' });

    expect(shown.burrs).toEqual({
      name: 'Original',
      note: 'gewählt, eingebaut',
    });
    expect(shown.others.map(({ name, note, take }) => [name, note, take])) //
      .toEqual([
        ['Nitro Blade', '', 'Nitro Blade nehmen'],
        ['Alt', 'eingebaut', undefined],
      ]);
    const [nitro] = shown.others;
    expect(nitro.rows.length).toBe(5);
    expect(nitro.rows[0].isSet).toBeFalse();
    expect(nitro.rows[0].name).toMatch(/^Mahlgrad 21, 36,4 Gramm/);
    // Nothing was ground with any others.
    expect('burrs' in view({ burrs, others: others.slice(2) })).toBeFalse();
  });

  it('say where the one that is set comes from if from another bean', () => {
    const takenFrom = { bean: 'Kiambu AA', at: at('2026-12-24T15:20') };
    expect(view({ set: '24', takenFrom }, words(CLICKS)).from).toEqual([
      '24 Klicks',
      ' kommt von ',
      'Kiambu AA',
      ', ',
      'gestern',
      ', ',
      { number: '15:20', unit: '' },
      '.',
    ]);
    expect('from' in view({ set: '24' })).toBeFalse();
    // Of one that is for another grinder there is another thing to say.
    expect('from' in view({ set: '', takenFrom })).toBeFalse();
  });
});
