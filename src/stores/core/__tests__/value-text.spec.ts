import moment from 'moment';

import 'moment/locale/de';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { IGrindScale } from '../../../interfaces/mill/iMill';
import { fileTranslator } from '../../../test-utils/translator';
import {
  amountText,
  amountValue,
  coffeeBrewTimeShown,
  costPerKgText,
  costValue,
  countFigure,
  dayText,
  durationShown,
  durationText,
  figureText,
  grindText,
  heldEmpty,
  millSpeedText,
  noteCells,
  ratingText,
  ratioText,
  restText,
  settingsDay,
  temperatureValue,
  timeText,
  ValueText,
  weightLossText,
} from '../value-text';

const t = fileTranslator(de);

/** A value as shown and said, without the figure the cards set apart. */
function words(
  value: ValueText | undefined,
): { shown: string; spoken: string } | undefined {
  return value && { shown: value.shown, spoken: value.spoken };
}
const tEn = fileTranslator(en);
/** The space between a number and its unit, so they never part. */
const _ = ' ';

describe('value texts', () => {
  describe('ratioText', () => {
    it('writes "1 : 2,07" with two decimals below 1 : 10', () => {
      expect(words(ratioText(18, 37.2, 'de', t))).toEqual({
        shown: `1${_}:${_}2,07`,
        spoken: '1 zu 2,07',
      });
      expect(words(ratioText(18, 36, 'en', tEn))).toEqual({
        shown: `1${_}:${_}2.00`,
        spoken: '1 to 2.00',
      });
    });

    it('writes one decimal from 1 : 10 and never groups thousands', () => {
      expect(words(ratioText(15, 250, 'de', t))?.shown).toBe(`1${_}:${_}16,7`);
      expect(words(ratioText(15, 150, 'de', t))?.shown).toBe(`1${_}:${_}10,0`);
      expect(words(ratioText(1, 1500, 'de', t))?.shown).toBe(
        `1${_}:${_}1500,0`,
      );
    });

    it('rounds first, then chooses the decimals', () => {
      expect(words(ratioText(18, 179.93, 'de', t))?.shown).toBe(
        `1${_}:${_}10,0`,
      );
      expect(words(ratioText(18, 179.8, 'de', t))?.shown).toBe(
        `1${_}:${_}9,99`,
      );
    });

    it('writes and says it in the digits that are asked for', () => {
      expect(words(ratioText(18, 36, 'de', t, { max: 2 }))).toEqual({
        shown: `1${_}:${_}2`,
        spoken: '1 zu 2',
      });
    });

    it('needs a dose and a quantity', () => {
      expect(words(ratioText(0, 250, 'de', t))).toBeUndefined();
      expect(words(ratioText(15, 0, 'de', t))).toBeUndefined();
      expect(words(ratioText(NaN, 250, 'de', t))).toBeUndefined();
    });
  });

  describe('amountText', () => {
    it('writes the stored unit after the number in the app language', () => {
      expect(amountText(17.9, 'g', 'de')).toBe(`17,9${_}g`);
      expect(amountText(200, 'ml', 'en')).toBe(`200${_}ml`);
    });

    it('groups thousands', () => {
      expect(amountText(1000, 'g', 'de')).toBe(`1.000${_}g`);
      expect(amountText(1000, 'g', 'en')).toBe(`1,000${_}g`);
    });

    it('keeps one decimal where asked', () => {
      expect(amountText(12.35, 'g', 'de', 1)).toBe(`12,4${_}g`);
    });

    it('is empty for nothing recorded', () => {
      expect(amountText(0, 'g', 'de')).toBe('');
      expect(amountText(Number('x'), 'g', 'de')).toBe('');
    });
  });

  describe('durationText', () => {
    it('writes minutes without a leading zero', () => {
      expect(words(durationText(27, 0, 0, 'de', t))).toEqual({
        shown: '0:27',
        spoken: '27 Sekunden',
      });
      expect(words(durationText(224, 0, 0, 'de', t))).toEqual({
        shown: '3:44',
        spoken: '3 Minuten 44 Sekunden',
      });
      expect(words(durationText(60, 0, 0, 'en', tEn))).toEqual({
        shown: '1:00',
        spoken: '1 minute',
      });
    });

    it('adds the hours from one hour on', () => {
      expect(words(durationText(3730, 0, 0, 'de', t))).toEqual({
        shown: '1:02:10',
        spoken: '1 Stunde 2 Minuten 10 Sekunden',
      });
    });

    it('adds the milliseconds the settings ask for, in the app language', () => {
      expect(words(durationText(27, 340, 1, 'de', t))).toEqual({
        shown: '0:27,3',
        spoken: '27,3 Sekunden',
      });
      expect(words(durationText(1, 50, 2, 'en', tEn))?.shown).toBe('0:01.05');
      expect(words(durationText(1, 0, 3, 'en', tEn))).toEqual({
        shown: '0:01.000',
        spoken: '1 second',
      });
    });

    it('shows the time alone where nothing is said', () => {
      expect(durationShown(224, 0, 0, 'de')).toBe('3:44');
      expect(durationShown(27, 340, 1, 'de')).toBe('0:27,3');
      expect(durationShown(0, 0, 0, 'de')).toBeUndefined();
    });

    it('shows the brew time after the first drip, with a minus before it', () => {
      const times = (brew: number, drip: number, dripMs = 0) => ({
        brew_time: brew,
        brew_time_milliseconds: 0,
        coffee_first_drip_time: drip,
        coffee_first_drip_time_milliseconds: dripMs,
      });
      expect(coffeeBrewTimeShown(times(30, 8), 0, 'de')).toBe('0:22');
      expect(coffeeBrewTimeShown(times(30, 0, 400), 1, 'de')).toBe('0:29,6');
      expect(coffeeBrewTimeShown(times(30, 40), 0, 'de')).toBe('-0:10');
      expect(coffeeBrewTimeShown(times(0, 0), 0, 'de')).toBeUndefined();
    });

    it('is undefined for no time', () => {
      expect(words(durationText(0, 0, 0, 'de', t))).toBeUndefined();
      expect(words(durationText(Number('x'), 0, 0, 'de', t))).toBeUndefined();
    });
  });

  it('writes a temperature in degrees Celsius', () => {
    expect(temperatureValue(93, 'de')?.shown).toBe(`93${_}°C`);
    expect(temperatureValue(92.5, 'de')?.figure).toEqual({
      number: '92,5',
      unit: '°C',
    });
    expect(temperatureValue(0, 'de')).toBeUndefined();
  });

  describe('grindText', () => {
    const clicks: IGrindScale = { kind: 'clicks', min: 0, max: 40 };
    const number: IGrindScale = { kind: 'number', min: 0, max: 10, step: 0.1 };
    const turns: IGrindScale = {
      kind: 'turns',
      turns: 3,
      numbers: 10,
      ticks: 10,
    };

    it('writes "Klicks" after the number where the grinder counts clicks', () => {
      expect(words(grindText('24', { grind_scale: clicks }, 'de', t))).toEqual({
        shown: '24 Klicks',
        spoken: '24 Klicks',
      });
      expect(
        words(grindText('24 clicks', { grind_scale: clicks }, 'en', tEn)),
      ).toEqual({ shown: '24 clicks', spoken: '24 clicks' });
    });

    it('writes a setting in the form of the scale of the grinder', () => {
      expect(
        words(grindText('2.4', { grind_scale: number }, 'de', t))?.shown,
      ).toBe('2,4');
      expect(
        words(grindText('2.4.7', { grind_scale: turns }, 'de', t)),
      ).toEqual({
        shown: '2.4.7',
        spoken: '2.4.7, Umdrehung 2, Zahl 4, Strich 7',
      });
    });

    it('keeps old free text as it is', () => {
      expect(
        words(grindText(' fein ', { grind_scale: clicks }, 'de', t)),
      ).toEqual({
        shown: 'fein',
        spoken: 'fein',
      });
      expect(words(grindText('56.0', undefined, 'de', t))?.shown).toBe('56.0');
      expect(words(grindText(14, undefined, 'de', t))?.shown).toBe('14');
    });

    it('makes a figure of a number without a scale, not of words', () => {
      const figure = (raw: unknown) =>
        grindText(raw, undefined, 'de', t)?.figure;

      expect(figure('24')).toEqual({ number: '24', unit: '' });
      expect(figure('18.5')).toEqual({ number: '18.5', unit: '' });
      expect(figure(14)).toEqual({ number: '14', unit: '' });
      expect(figure('fein')).toBeUndefined();
      expect(figure('24 fein')).toBeUndefined();
    });

    it('is undefined without a grind size', () => {
      expect(words(grindText('', undefined, 'de', t))).toBeUndefined();
      expect(
        words(grindText(null, { grind_scale: clicks }, 'de', t)),
      ).toBeUndefined();
    });
  });

  it('writes the speed of the grinder as a value of its own', () => {
    expect(words(millSpeedText(1200, 'de', t))).toEqual({
      shown: `1.200${_}U/min`,
      spoken: '1.200 Umdrehungen pro Minute',
    });
    expect(words(millSpeedText(800, 'en', tEn))?.shown).toBe(`800${_}rpm`);
    expect(words(millSpeedText(0, 'de', t))).toBeUndefined();
  });

  describe('ratingText', () => {
    it('writes stars as "★ 4", said as "4 von 5"', () => {
      expect(words(ratingText(4, 5, 1, 'de', t))).toEqual({
        shown: '★ 4',
        spoken: '4 von 5',
      });
      expect(words(ratingText(4.5, 5, 0.5, 'de', t))?.shown).toBe('★ 4,5');
    });

    it('shows and says a rating with the same digits', () => {
      expect(words(ratingText(4.25, 5, 0.5, 'de', t))).toEqual({
        shown: '★ 4,25',
        spoken: '4,25 von 5',
      });
    });

    it('keeps a rating off the steps of the scale as stored', () => {
      expect(words(ratingText(4.5, 5, 1, 'de', t)).shown).toBe('★ 4,5');
      expect(words(ratingText(7.25, 10, 1, 'en', tEn)).shown).toBe('7.25/10');
    });

    it('writes points on the scale of the settings', () => {
      expect(words(ratingText(8, 10, 1, 'de', t))).toEqual({
        shown: '8/10',
        spoken: '8 von 10',
      });
      expect(words(ratingText(7.5, 100, 0.5, 'en', tEn))).toEqual({
        shown: '7.5/100',
        spoken: '7.5 of 100',
      });
    });

    it('writes "Nicht bewertet" for no rating', () => {
      expect(words(ratingText(0, 5, 1, 'de', t))).toEqual({
        shown: 'Nicht bewertet',
        spoken: 'Nicht bewertet',
      });
    });

    it('writes a rating above a smaller scale without the scale', () => {
      expect(words(ratingText(8, 5, 1, 'de', t))).toEqual({
        shown: '8',
        spoken: '8',
      });
    });
  });

  describe('dayText', () => {
    let locale: string;
    const now = moment('2026-12-16T10:00:00');
    const unix = (day: string) => moment(day).unix();
    const formats = {
      date: t('PREPARATION_LIST_DATE'),
      withYear: t('PREPARATION_LIST_DATE_YEAR'),
    };

    beforeAll(() => {
      locale = moment.locale();
      moment.locale('de');
    });
    afterAll(() => moment.locale(locale));

    it('writes the day and the short month, the year only outside this year', () => {
      expect(dayText(unix('2026-12-14T08:00'), formats, now)).toEqual({
        shown: `14.${_}Dez.`,
        spoken: `14.${_}Dezember`,
      });
      expect(dayText(unix('2025-11-18T08:00'), formats, now).shown).toBe(
        `18.${_}Nov. 2025`,
      );
    });

    it('writes nothing for the time of a date that is missing or cannot be read', () => {
      expect(dayText(moment.invalid().unix(), formats, now)).toEqual({
        shown: '',
        spoken: '',
      });
    });
  });

  describe('costValue', () => {
    it('writes two decimals and the currency of the settings', () => {
      expect(costValue(18.9, 'de', 'EUR').shown).toBe(`18,90${_}€`);
      expect(costValue(3.335, 'de', 'EUR').shown).toBe(`3,34${_}€`);
      expect(costValue(1250, 'de', 'EUR').shown).toBe(`1.250,00${_}€`);
      expect(costValue(1200, 'en', 'USD').shown).toBe(`1,200.00${_}$`);
      expect(costValue(11.75, 'zh_TW', 'TWD').shown).toBe(`11.75${_}NT$`);
    });

    it('writes a currency without decimals without them, unless the cost has some', () => {
      expect(costValue(1500, 'de', 'JPY').shown).toBe(`1.500${_}¥`);
      expect(costValue(1500.5, 'de', 'JPY').shown).toBe(`1.500,5${_}¥`);
      expect(costValue(1500, 'en', 'JPY').shown).toBe(`1,500${_}¥`);
      expect(costValue(0, 'de', 'JPY').shown).toBe(`0${_}¥`);
    });

    it('writes at most two decimals, also of a currency with three', () => {
      expect(costValue(3.4567, 'en', 'KWD').shown).toMatch(/^3\.46\s/);
    });

    it('writes two decimals for 0, in German and English', () => {
      expect(costValue(0, 'de', 'EUR').shown).toBe(`0,00${_}€`);
      expect(costValue(186.4, 'de', 'EUR').shown).toBe(`186,40${_}€`);
      expect(costValue(186.4, 'en', 'EUR').shown).toBe(`186.40${_}€`);
    });

    it('writes two decimals for settings without a readable currency', () => {
      for (const currency of ['', 'not a code', null, undefined]) {
        expect(costValue(5, 'en', currency).shown)
          .withContext(`${currency}`)
          .toMatch(/^5\.00/);
      }
    });

    it('names a currency without a symbol by its code', () => {
      expect(costValue(5, 'de', 'XYZ').shown).toBe(`5,00${_}XYZ`);
    });
  });

  describe('costPerKgText', () => {
    it('puts the price of a kilogram behind the cost, whose number stands out', () => {
      expect(costPerKgText(16.9, 250, 'de', 'EUR', t)).toEqual({
        shown: '16,90\u00a0€ (67,60\u00a0€/kg)',
        spoken: '16,90\u00a0€ (67,60\u00a0€/kg)',
        figure: { number: '16,90', unit: '€ (67,60\u00a0€/kg)' },
      });
      expect(costPerKgText(1500, 500, 'en', 'JPY', tEn).shown).toBe(
        '1,500\u00a0¥ (3,000\u00a0¥/kg)',
      );
    });
  });

  describe('restText', () => {
    it('writes the rest of the bag of its weight, with at most one decimal', () => {
      expect(restText(927.43, 1000, 'de', t)).toEqual({
        shown: `927,4${_}g von 1.000${_}g`,
        spoken: '927,4 von 1.000 Gramm',
      });
      expect(restText(213, 250, 'en', tEn)).toEqual({
        shown: `213${_}g of 250${_}g`,
        spoken: '213 of 250 grams',
      });
    });

    it('names an empty bag empty', () => {
      expect(restText(0, 250, 'de', t)).toEqual({
        shown: 'leer',
        spoken: 'leer',
      });
    });

    it('is undefined for a bag without a weight', () => {
      expect(restText(0, 0, 'de', t)).toBeUndefined();
    });
  });

  describe('figures for the cards', () => {
    it('hands a number and its unit over as they are written', () => {
      expect(amountValue(17.9, 'g', 'de')?.figure).toEqual({
        number: '17,9',
        unit: 'g',
      });
      expect(costValue(12.5, 'de', 'EUR').figure).toEqual({
        number: '12,50',
        unit: '€',
      });
      expect(millSpeedText(1200, 'de', t)?.figure).toEqual({
        number: '1.200',
        unit: t('MILL_SPEED_UNIT'),
      });
      expect(ratioText(18, 37.2, 'de', t)?.figure).toEqual({
        number: `1${_}:${_}2,07`,
        unit: '',
      });
      expect(durationText(27, 0, 0, 'de', t)?.figure).toEqual({
        number: '0:27',
        unit: '',
      });
      expect(ratingText(4, 5, 1, 'de', t)?.figure?.number).toBe('★ 4');
    });

    it('finds the number in a translated count, in any language', () => {
      expect(countFigure('12 Tage', '12')?.figure).toEqual({
        number: '12',
        unit: 'Tage',
      });
      expect(countFigure('12日', '12')?.figure).toEqual({
        number: '12',
        unit: '日',
      });
      expect(countFigure('vor 12 Tagen', '12')?.figure).toBeUndefined();
      expect(countFigure('', '12')).toBeUndefined();
    });

    it('leaves a text and a missing rating without a figure', () => {
      expect(ratingText(0, 5, 1, 'de', t)?.figure).toBeUndefined();
      expect(figureText('18', 'g')).toEqual({
        shown: `18${_}g`,
        spoken: `18${_}g`,
        figure: { number: '18', unit: 'g' },
      });
    });
  });
  describe('heldEmpty', () => {
    it('marks a value without a text "–", said as not recorded, and keeps one with a text', () => {
      expect(
        heldEmpty(
          { key: 'age', shown: '', spoken: '', figure: undefined },
          'nicht erfasst',
        ),
      ).toEqual({
        key: 'age',
        shown: '–',
        spoken: 'nicht erfasst',
        figure: undefined,
      });
      const kept = { key: 'age', shown: '12 Tage', spoken: '12 Tage' };
      expect(heldEmpty(kept, 'nicht erfasst')).toBe(kept);
    });
  });

  describe('noteCells', () => {
    it('gives a note one cell over the full width, clamped where asked, none without a note', () => {
      expect(noteCells('Saftig.', 'Notizen', true)).toEqual([
        {
          key: 'note',
          label: 'Notizen',
          shown: 'Saftig.',
          wide: true,
          clamp: true,
        },
      ]);
      expect(noteCells('', 'Notizen', false)).toEqual([]);
    });
  });
});

describe('weightLossText', () => {
  it('writes the share and the grams a roast lost in the app language', () => {
    expect(
      weightLossText({ percent: (200 / 1200) * 100, grams: 200 }, 'de'),
    ).toEqual({
      shown: '16,67\u00a0% (200\u00a0g)',
      spoken: '16,67\u00a0% (200\u00a0g)',
    });
    expect(weightLossText({ percent: 12.5, grams: 31.25 }, 'en').shown).toBe(
      '12.5\u00a0% (31.3\u00a0g)',
    );
  });
});

describe('timeText', () => {
  it('writes the time of day, also of a time stored as text', () => {
    const at = moment('2026-12-04T08:14:00').unix();

    expect(timeText(at, 'de')).toBe('08:14');
    expect(timeText(String(at) as unknown as number, 'en')).toBe('08:14');
  });

  it('is empty without a time that can be read, and does not throw', () => {
    for (const at of [undefined, null, Number.NaN, 'soon', '']) {
      expect(timeText(at as number, 'de'))
        .withContext(String(at))
        .toBe('');
    }
  });
});

describe('settingsDay', () => {
  it('writes a stored day or unix seconds in the format of the settings', () => {
    const day = '2026-02-19T08:00:00.000Z';
    expect(settingsDay(day, 'DD.MM.YYYY')).toBe('19.02.2026');
    expect(settingsDay(day, 'YYYY-MM-DD')).toBe('2026-02-19');
    expect(settingsDay(Date.parse(day) / 1000, 'DD.MM.YYYY')).toBe(
      '19.02.2026',
    );
  });

  it('reads a day stored by an older version as the card does', () => {
    expect(settingsDay('Thu Feb 19 2026 08:00:00 GMT+0100', 'DD.MM.YYYY')).toBe(
      '19.02.2026',
    );
  });

  it('names no day for an empty, missing or broken one', () => {
    for (const day of ['', null, undefined, 'soon', Number.NaN]) {
      expect(settingsDay(day, 'DD.MM.YYYY'))
        .withContext(String(day))
        .toBeUndefined();
    }
  });
});
