import moment from 'moment';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { fileTranslator } from '../../../test-utils/translator';
import type { BeanUsage } from '../../beans/bean-usage.store';
import {
  BeanLine,
  BeanLineSources,
  beanStock,
  brewBeanLines,
  StockBean,
} from '../bean-line-rules';
import { partTitles } from '../brew-bean-names';
import type { BrewBeanFields } from '../brew-bean-rules';

const GERMAN = { t: fileTranslator(de), language: 'de' };
const ENGLISH = { t: fileTranslator(en), language: 'en' };
const NOW = moment('2026-12-24T09:41').valueOf();
const daysAgo = (days: number) =>
  moment(NOW).subtract(days, 'days').toISOString();

type SpecBean = ReturnType<BeanLineSources['beanOf']>;

function bean(name: string, changes: Partial<SpecBean> = {}): SpecBean {
  return {
    name,
    weight: 250,
    roastingDate: daysAgo(14),
    finished: false,
    frozenDate: '',
    unfrozenDate: '',
    attachments: [],
    roast_range: 0,
    ...changes,
  };
}

const BEANS: Record<string, SpecBean> = {
  daterra: bean('Daterra Sweet Collection', {
    weight: 1000,
    roastingDate: daysAgo(12),
    roast_range: 4,
  }),
  kiambu: bean('Kiambu AA', { attachments: ['kiambu.jpg', 'back.jpg'] }),
  guji: bean('Guji Natural', { roastingDate: daysAgo(8) }),
  nextGuji: bean('Guji Natural', { roastingDate: daysAgo(3) }),
  unweighed: bean('Hausmischung', { weight: 0, roastingDate: '' }),
};
/** Grams that the brews so far have taken. */
const USED: Record<string, number> = { daterra: 380, kiambu: 72, guji: 40 };

const usage = (grams: number, lastBrewAt = NOW / 1000): BeanUsage => ({
  brews: 1,
  grams,
  lastBrewAt,
});

const SOURCES: BeanLineSources = {
  ...GERMAN,
  at: NOW,
  isToCome: true,
  beanOf: (uuid) => BEANS[uuid],
  usageOf: (uuid) => (USED[uuid] ? usage(USED[uuid]) : undefined),
  titlesOf: (parts) =>
    partTitles(parts, (uuid) => BEANS[uuid], {
      none: () => 'Bohne nicht vorhanden',
      numbered: (number) => `Bohne ${number}`,
      date: (date) => moment(date).format('DD.MM.'),
      andMore: () => '',
      grams: () => '',
    }),
};

/** "kiambu 10/10.2 + guji 5/5.1": beans with their dose and the weight of their beans. */
function brewOf(text: string): BrewBeanFields {
  const parts = text.split(' + ').map((part) => {
    const [uuid, weights = '0'] = part.split(' ');
    const [grind_weight, bean_weight_in = 0] = weights.split('/').map(Number);
    return { bean: uuid, grind_weight, bean_weight_in };
  });
  const sum = (key: 'grind_weight' | 'bean_weight_in') =>
    parts.reduce((total, part) => total + part[key], 0);
  return {
    bean: parts[0].bean,
    grind_weight: sum('grind_weight'),
    bean_weight_in: sum('bean_weight_in'),
    ...(parts.length > 1 && { bean_parts: parts }),
  };
}

const linesOf = (brew: string, changes: Partial<BeanLineSources> = {}) =>
  brewBeanLines(brewOf(brew), { ...SOURCES, ...changes });
/** As a row of the card reads: name, rest, age, and a hint below its dose. A "!" is low. */
const textOf = ({ name, apart, rest, isLow, age, tooMuch }: BeanLine) =>
  [
    apart ? `${name} (${apart})` : name,
    rest && `${rest.text}${isLow ? '!' : ''}`,
    age,
    tooMuch && `[${tooMuch}]`,
  ]
    .filter(Boolean)
    .join(' · ')
    .replaceAll('\u00a0', ' ');
const texts = (brew: string, changes: Partial<BeanLineSources> = {}) =>
  linesOf(brew, changes).map(textOf);
/** With `left` grams in the bag. */
const with_ = (uuid: string, left: number): Partial<BeanLineSources> => ({
  usageOf: (one) =>
    one === uuid ? usage(BEANS[uuid].weight - left) : SOURCES.usageOf(one),
});

describe('the beans of a brew', () => {
  it('one: with what is left of its bag and its age', () => {
    const [line] = linesOf('daterra 18');

    expect(textOf(line)).toBe(
      'Daterra Sweet Collection · noch 620 g · 12 Tage alt',
    );
    expect(line.rest.short).toBe('620\u00a0g');
    expect(line.bean).toBe('daterra');
  });

  it('two and three: each with its own bag', () => {
    expect(texts('kiambu 10/10.2 + guji 5/5.1')).toEqual([
      'Kiambu AA · noch 178 g · 14 Tage alt',
      'Guji Natural · noch 210 g · 8 Tage alt',
    ]);
    expect(texts('daterra 8 + guji 5 + kiambu 5')).toEqual([
      'Daterra Sweet Collection · noch 620 g · 12 Tage alt',
      'Guji Natural · noch 210 g · 8 Tage alt',
      'Kiambu AA · noch 178 g · 14 Tage alt',
    ]);
  });

  it('two of one name: told apart as anywhere in the app', () => {
    expect(texts('guji 9 + nextGuji 9')).toEqual([
      'Guji Natural (16.12.) · noch 210 g · 8 Tage alt',
      'Guji Natural (21.12.) · noch 250 g · 3 Tage alt',
    ]);
  });

  it('with their first photo and their roast', () => {
    const [kiambu, daterra] = linesOf('kiambu 9 + daterra 9');

    expect(kiambu.photo).toBe('kiambu.jpg');
    expect(kiambu.roast).toBe(0);
    expect(daterra.photo).toBeUndefined();
    expect(daterra.roast).toBe(4);
    // Stored by an app that knew neither of them.
    const old = bean('Alt', { attachments: undefined, roast_range: undefined });
    const [line] = linesOf('kiambu 9', { beanOf: () => old });
    expect(line.photo).toBeUndefined();
    expect(line.roast).toBe(0);
  });

  describe('of whose bag', () => {
    it('a quarter or less is left: low, as the lists of beans say it', () => {
      expect(texts('kiambu 18', with_('kiambu', 63))).toEqual([
        'Kiambu AA · noch 63 g · 14 Tage alt',
      ]);
      expect(texts('kiambu 18', with_('kiambu', 62))).toEqual([
        'Kiambu AA · noch 62 g! · 14 Tage alt',
      ]);
    });

    it('less is left than the brew takes: say so, to a tenth of a gram', () => {
      expect(texts('kiambu 18', with_('kiambu', 18))).toEqual([
        'Kiambu AA · noch 18 g! · 14 Tage alt',
      ]);

      const [line] = linesOf('kiambu 18', with_('kiambu', 17.6));
      expect(textOf(line)).toBe(
        'Kiambu AA · nur noch 17,6 g! · 14 Tage alt · [nur noch 17,6 g in der Packung]',
      );
      // In a narrow place as well, as the colour alone would not say it.
      expect(line.rest.short).toBe('nur noch 17,6\u00a0g');
    });

    it('less is left, but more than a quarter: too much, and yet not low', () => {
      expect(texts('kiambu 80', with_('kiambu', 70))).toEqual([
        'Kiambu AA · nur noch 70 g · 14 Tage alt · [nur noch 70 g in der Packung]',
      ]);
    });

    it('less is left in a blend: only at that bean, by its own share', () => {
      expect(texts('daterra 10 + kiambu 10', with_('kiambu', 9))).toEqual([
        'Daterra Sweet Collection · noch 620 g · 12 Tage alt',
        'Kiambu AA · nur noch 9 g! · 14 Tage alt · [nur noch 9 g in der Packung]',
      ]);
    });

    it('is taken what the app will count: the beans, and without them the dose', () => {
      const isTooMuch = (brew: string) =>
        !!linesOf(brew, with_('kiambu', 18.1))[0].tooMuch;

      expect(isTooMuch('kiambu 18')).toBeFalse();
      expect(isTooMuch('kiambu 18/18.3')).toBeTrue();
      expect(isTooMuch('kiambu 18.2/18')).toBeFalse();
    });

    it('nothing is left', () => {
      expect(texts('kiambu 18', with_('kiambu', 0))).toEqual([
        'Kiambu AA · leer! · 14 Tage alt · [die Packung ist leer]',
      ]);
      expect(texts('kiambu', with_('kiambu', 0))).toEqual([
        'Kiambu AA · leer! · 14 Tage alt',
      ]);
      // More was taken than was in it.
      expect(texts('kiambu', with_('kiambu', -7))).toEqual([
        'Kiambu AA · leer! · 14 Tage alt',
      ]);
    });

    it('only a trace is left: whole grams otherwise, but no "0 g"', () => {
      const rest = (left: number) =>
        linesOf('kiambu', with_('kiambu', left))[0].rest.short;

      expect(rest(177.6)).toBe('178\u00a0g');
      expect(rest(0.4)).toBe('0,4\u00a0g');
    });

    it('nobody has entered the weight: nothing to say', () => {
      const [line] = linesOf('unweighed 18');

      expect(textOf(line)).toBe('Hausmischung');
      expect(line.isLow).toBeFalse();
      expect(line.tooMuch).toBeUndefined();
    });
  });

  it('are in their bags no more once the shot is over: their dose is counted', () => {
    const left = with_('kiambu', 9);

    expect(texts('kiambu 18', { ...left, isToCome: false })).toEqual([
      'Kiambu AA · noch 9 g! · 14 Tage alt',
    ]);
  });

  it('are gone or not chosen: named so, and nothing else', () => {
    const [line] = linesOf('deleted 18');

    expect(line).toEqual({
      bean: '',
      name: 'Bohne nicht vorhanden',
      apart: '',
      roast: 0,
      isLow: false,
    });
    expect(texts('kiambu 9 + deleted 9')).toEqual([
      'Kiambu AA · noch 178 g · 14 Tage alt',
      'Bohne nicht vorhanden',
    ]);
  });

  it('in English', () => {
    expect(
      texts('kiambu 18 + guji 5', { ...ENGLISH, ...with_('kiambu', 17.6) }),
    ).toEqual([
      'Kiambu AA · only 17.6 g left! · 14 days old · [only 17.6 g left in the bag]',
      'Guji Natural · 210 g left · 8 days old',
    ]);
    expect(
      linesOf('kiambu 18', { ...ENGLISH, ...with_('kiambu', 0) })[0].tooMuch,
    ).toBe('the bag is empty');
  });
});

describe('the age of a bean', () => {
  const ageOf = (
    changes: Partial<StockBean>,
    at = NOW,
    used: BeanUsage | undefined = undefined,
  ) => beanStock(bean('Kiambu AA', changes), used, { ...GERMAN, at }).age;

  it('is told in days', () => {
    expect(ageOf({ roastingDate: daysAgo(12) })).toBe('12 Tage alt');
    expect(ageOf({ roastingDate: daysAgo(1) })).toBe('1 Tag alt');
    expect(ageOf({ roastingDate: daysAgo(0) })).toBe('0 Tage alt');
  });

  it('is not told without a roasting date, nor before that day', () => {
    expect(ageOf({ roastingDate: '' })).toBeUndefined();
    expect(ageOf({ roastingDate: daysAgo(-3) })).toBeUndefined();
  });

  it('hardly grows in the freezer', () => {
    expect(
      ageOf({ roastingDate: daysAgo(105), frozenDate: daysAgo(100) }),
    ).toBe('6 Tage alt');
  });

  it('is that of a stored brew when it was made, also of an archived bean', () => {
    const tenDaysAgo = moment(NOW).subtract(10, 'days').valueOf();
    const lastBrew = usage(100, moment(NOW).subtract(4, 'days').unix());

    expect(ageOf({ finished: true }, NOW, lastBrew)).toBe('10 Tage alt');
    expect(ageOf({ finished: true }, tenDaysAgo, lastBrew)).toBe('4 Tage alt');
    expect(ageOf({ finished: false }, tenDaysAgo, lastBrew)).toBe('4 Tage alt');
  });

  it('stands beside the rest in a row that offers the bean', () => {
    const stock = beanStock(BEANS.kiambu, usage(236), { ...GERMAN, at: NOW });

    expect(stock).toEqual({
      rest: { text: 'noch 14\u00a0g', short: '14\u00a0g' },
      isLow: true,
      age: '14 Tage alt',
      ageShort: '14 Tage',
    });
  });
});
