import moment from 'moment';

import 'moment/locale/de';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { IGrindScale } from '../../../interfaces/mill/iMill';
import { fileTranslator } from '../../../test-utils/translator';
import {
  amountText,
  costText,
  dayText,
  durationText,
  grindText,
  millSpeedText,
  NO_VALUE,
  noValue,
  ratingText,
  ratioText,
  restText,
  temperatureText,
} from '../value-text';

const t = fileTranslator(de);
const tEn = fileTranslator(en);
/** The space between a number and its unit, so they never part. */
const _ = ' ';

describe('value texts', () => {
  describe('ratioText', () => {
    it('writes "1 : 2,07" with two decimals below 1 : 10', () => {
      expect(ratioText(18, 37.2, 'de', t)).toEqual({
        shown: `1${_}:${_}2,07`,
        spoken: '1 zu 2,07',
      });
      expect(ratioText(18, 36, 'en', tEn)).toEqual({
        shown: `1${_}:${_}2.00`,
        spoken: '1 to 2.00',
      });
    });

    it('writes one decimal from 1 : 10 and never groups thousands', () => {
      expect(ratioText(15, 250, 'de', t)?.shown).toBe(`1${_}:${_}16,7`);
      expect(ratioText(15, 150, 'de', t)?.shown).toBe(`1${_}:${_}10,0`);
      expect(ratioText(1, 1500, 'de', t)?.shown).toBe(`1${_}:${_}1500,0`);
    });

    it('needs a dose and a quantity', () => {
      expect(ratioText(0, 250, 'de', t)).toBeUndefined();
      expect(ratioText(15, 0, 'de', t)).toBeUndefined();
      expect(ratioText(NaN, 250, 'de', t)).toBeUndefined();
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

    it('is empty for nothing recorded', () => {
      expect(amountText(0, 'g', 'de')).toBe('');
      expect(amountText(Number('x'), 'g', 'de')).toBe('');
    });
  });

  describe('durationText', () => {
    it('writes minutes without a leading zero', () => {
      expect(durationText(27, 0, 0, 'de', t)).toEqual({
        shown: '0:27',
        spoken: '27 Sekunden',
      });
      expect(durationText(224, 0, 0, 'de', t)).toEqual({
        shown: '3:44',
        spoken: '3 Minuten 44 Sekunden',
      });
      expect(durationText(60, 0, 0, 'en', tEn)).toEqual({
        shown: '1:00',
        spoken: '1 minute',
      });
    });

    it('adds the hours from one hour on', () => {
      expect(durationText(3730, 0, 0, 'de', t)).toEqual({
        shown: '1:02:10',
        spoken: '1 Stunde 2 Minuten 10 Sekunden',
      });
    });

    it('adds the milliseconds the settings ask for, in the app language', () => {
      expect(durationText(27, 340, 1, 'de', t)).toEqual({
        shown: '0:27,3',
        spoken: '27,3 Sekunden',
      });
      expect(durationText(1, 50, 2, 'en', tEn)?.shown).toBe('0:01.05');
      expect(durationText(1, 0, 3, 'en', tEn)).toEqual({
        shown: '0:01.000',
        spoken: '1 second',
      });
    });

    it('is undefined for no time', () => {
      expect(durationText(0, 0, 0, 'de', t)).toBeUndefined();
      expect(durationText(Number('x'), 0, 0, 'de', t)).toBeUndefined();
    });
  });

  it('writes a temperature in degrees Celsius', () => {
    expect(temperatureText(93, 'de')).toBe(`93${_}°C`);
    expect(temperatureText(92.5, 'de')).toBe(`92,5${_}°C`);
    expect(temperatureText(0, 'de')).toBe('');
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
      expect(grindText('24', { grind_scale: clicks }, 'de', t)).toEqual({
        shown: '24 Klicks',
        spoken: '24 Klicks',
      });
      expect(
        grindText('24 clicks', { grind_scale: clicks }, 'en', tEn),
      ).toEqual({ shown: '24 clicks', spoken: '24 clicks' });
    });

    it('writes a setting in the form of the scale of the grinder', () => {
      expect(grindText('2.4', { grind_scale: number }, 'de', t)?.shown).toBe(
        '2,4',
      );
      expect(grindText('2.4.7', { grind_scale: turns }, 'de', t)).toEqual({
        shown: '2.4.7',
        spoken: '2.4.7, Umdrehung 2, Zahl 4, Strich 7',
      });
    });

    it('keeps old free text as it is', () => {
      expect(grindText(' fein ', { grind_scale: clicks }, 'de', t)).toEqual({
        shown: 'fein',
        spoken: 'fein',
      });
      expect(grindText('56.0', undefined, 'de', t)?.shown).toBe('56.0');
      expect(grindText(14, undefined, 'de', t)?.shown).toBe('14');
    });

    it('is undefined without a grind size', () => {
      expect(grindText('', undefined, 'de', t)).toBeUndefined();
      expect(grindText(null, { grind_scale: clicks }, 'de', t)).toBeUndefined();
    });
  });

  it('writes the speed of the grinder as a value of its own', () => {
    expect(millSpeedText(1200, 'de', t)).toEqual({
      shown: `1.200${_}U/min`,
      spoken: '1.200 Umdrehungen pro Minute',
    });
    expect(millSpeedText(800, 'en', tEn)?.shown).toBe(`800${_}rpm`);
    expect(millSpeedText(0, 'de', t)).toBeUndefined();
  });

  describe('ratingText', () => {
    it('writes stars as "★ 4", said as "4 von 5"', () => {
      expect(ratingText(4, 5, 1, 'de', t)).toEqual({
        shown: '★ 4',
        spoken: '4 von 5',
      });
      expect(ratingText(4.5, 5, 0.5, 'de', t)?.shown).toBe('★ 4,5');
    });

    it('keeps a rating off the steps of the scale as stored', () => {
      expect(ratingText(4.5, 5, 1, 'de', t).shown).toBe('★ 4,5');
      expect(ratingText(7.25, 10, 1, 'en', tEn).shown).toBe('7.25/10');
    });

    it('writes points on the scale of the settings', () => {
      expect(ratingText(8, 10, 1, 'de', t)).toEqual({
        shown: '8/10',
        spoken: '8 von 10',
      });
      expect(ratingText(7.5, 100, 0.5, 'en', tEn)).toEqual({
        shown: '7.5/100',
        spoken: '7.5 of 100',
      });
    });

    it('writes "Nicht bewertet" for no rating', () => {
      expect(ratingText(0, 5, 1, 'de', t)).toEqual({
        shown: 'Nicht bewertet',
        spoken: 'Nicht bewertet',
      });
    });

    it('writes a rating above a smaller scale without the scale', () => {
      expect(ratingText(8, 5, 1, 'de', t)).toEqual({
        shown: '8',
        spoken: '8',
      });
    });
  });

  describe('dayText', () => {
    let locale: string;
    const now = moment('2026-12-16T10:00:00');
    const unix = (day: string) => moment(day).unix();

    beforeAll(() => {
      locale = moment.locale();
      moment.locale('de');
    });
    afterAll(() => moment.locale(locale));

    it('writes the day and the short month, the year only outside this year', () => {
      expect(dayText(unix('2026-12-14T08:00'), now, t)).toEqual({
        shown: `14.${_}Dez.`,
        spoken: `14.${_}Dezember`,
      });
      expect(dayText(unix('2025-11-18T08:00'), now, t).shown).toBe(
        `18.${_}Nov. 2025`,
      );
    });

    it('adds the weekday where asked', () => {
      expect(dayText(unix('2026-12-14T08:00'), now, t, true)).toEqual({
        shown: `Mo., 14.${_}Dez.`,
        spoken: `Montag, 14.${_}Dezember`,
      });
      expect(dayText(unix('2025-11-18T08:00'), now, t, true).shown).toBe(
        `Di., 18.${_}Nov. 2025`,
      );
    });
  });

  describe('costText', () => {
    it('writes two decimals and the currency of the settings', () => {
      expect(costText(18.9, 'de', 'EUR')).toBe(`18,90${_}€`);
      expect(costText(3.335, 'de', 'EUR')).toBe(`3,34${_}€`);
      expect(costText(1250, 'de', 'EUR')).toBe(`1.250,00${_}€`);
      expect(costText(1200, 'en', 'USD')).toBe(`1,200.00${_}$`);
      expect(costText(11.75, 'zh_TW', 'TWD')).toBe(`11.75${_}NT$`);
    });

    it('names a currency without a symbol by its code', () => {
      expect(costText(5, 'de', 'XYZ')).toBe(`5,00${_}XYZ`);
    });
  });

  describe('restText', () => {
    it('writes the rest of the bag of its weight, with at most one decimal', () => {
      expect(restText(927.43, 1000, 'de', t)).toEqual({
        shown: `927,4${_}g von 1.000${_}g`,
        spoken: 'Rest 927,4 von 1.000 Gramm',
      });
      expect(restText(213, 250, 'en', tEn)).toEqual({
        shown: `213${_}g of 250${_}g`,
        spoken: 'Remaining 213 of 250 grams',
      });
    });

    it('names an empty bag empty', () => {
      expect(restText(0, 250, 'de', t)).toEqual({
        shown: 'Restmenge: leer',
        spoken: 'Restmenge: leer',
      });
    });

    it('is undefined for a bag without a weight', () => {
      expect(restText(0, 0, 'de', t)).toBeUndefined();
    });
  });

  it('shows a dash for a value not recorded, said "nicht erfasst"', () => {
    expect(NO_VALUE).toBe('–');
    expect(noValue(t)).toEqual({ shown: '–', spoken: 'nicht erfasst' });
  });
});
