import german from '../../../../../assets/i18n/de.json';
import { fileTranslator } from '../../../../../test-utils/translator';
import { areLong, StockPart, StripBean, stripBeans } from '../strip-rules';

const DATERRA: StripBean = {
  bean: 'daterra',
  name: 'Daterra Sweet Collection',
  apart: '',
  roast: 4,
  rest: { text: 'noch 620\u00a0g', short: '620\u00a0g' },
  isLow: false,
  age: '12 Tage alt',
};
const KIAMBU: StripBean = {
  ...DATERRA,
  bean: 'kiambu',
  name: 'Kiambu AA',
  rest: { text: 'noch 14\u00a0g', short: '14\u00a0g' },
  isLow: true,
  age: '14 Tage alt',
};

const g = (text: string) => ({ text, unit: 'g' });

describe('stripBeans', () => {
  const t = fileTranslator(german);
  const stockOf = (...beans: StripBean[]) =>
    stripBeans(beans, t).stock.map(
      ({ text, short, tone }: StockPart) =>
        `${text}${short ? ` (${short})` : ''}${tone ? ` ${tone}` : ''}`,
    );

  it('names a bean, below it what is left of its bag and how old its roast is', () => {
    expect(stripBeans([DATERRA], t).names).toBe('Daterra Sweet Collection');
    expect(stockOf(DATERRA)).toEqual([
      'noch 620\u00a0g (620\u00a0g)',
      '12 Tage alt',
    ]);
    expect(stockOf({ ...DATERRA, rest: undefined })).toEqual(['12 Tage alt']);
    expect(stockOf({ ...DATERRA, age: undefined })).toEqual([
      'noch 620\u00a0g (620\u00a0g)',
    ]);
    expect(stockOf({ ...DATERRA, rest: undefined, age: undefined })).toEqual(
      [],
    );
  });

  it('says of a bag that is nearly empty so, in the place of the age', () => {
    expect(stockOf(KIAMBU)).toEqual([
      'noch 14\u00a0g (14\u00a0g)',
      'fast leer low',
    ]);
  });

  it('says of an empty one only that', () => {
    const rest = { text: 'leer', short: 'leer' };
    expect(stockOf({ ...KIAMBU, rest })).toEqual(['leer low']);
  });

  it('warns where the dose is larger than what is left, and says nothing else then', () => {
    const rest = { text: 'nur noch 14\u00a0g', short: 'nur noch 14\u00a0g' };
    expect(
      stockOf({
        ...KIAMBU,
        rest,
        tooMuch: 'nur noch 14\u00a0g in der Packung',
      }),
    ).toEqual(['nur noch 14\u00a0g warn']);
  });

  it('names both of two beans, below them the dose of each', () => {
    const two = [
      { ...DATERRA, dose: g('9') },
      { ...KIAMBU, dose: g('') },
    ];
    expect(stripBeans(two, t).names).toBe(
      'Daterra Sweet Collection + Kiambu AA',
    );
    expect(stockOf(...two)).toEqual(['9\u00a0g + –\u00a0g']);
  });

  it('says which of two beans of one name, by what tells them apart', () => {
    const two = ['12.12.2026', '24.12.2026'].map((apart) => ({
      ...KIAMBU,
      apart,
    }));
    expect(stripBeans(two, t).names).toBe(
      'Kiambu AA (12.12.2026) + Kiambu AA (24.12.2026)',
    );
  });

  it('counts the others from three on, and still says each', () => {
    const three = [DATERRA, KIAMBU, { ...KIAMBU, name: 'Sidamo' }];
    const { names, said } = stripBeans(three, t);
    expect(names).toBe('Daterra Sweet Collection + 2 weitere');
    expect(said).toBe('Daterra Sweet Collection + Kiambu AA + Sidamo');
  });

  it('leaves the doses out where the brew has none', () => {
    expect(stockOf(DATERRA, KIAMBU)).toEqual([]);
  });
});

describe('names beside the pictures', () => {
  const letters = (count: number) => 'a'.repeat(count);

  it('are long from 33 letters of the beans or 27 of the method on', () => {
    expect(areLong(letters(32), letters(26))).toBeFalse();
    expect(areLong(letters(33), letters(1))).toBeTrue();
    expect(areLong(letters(1), letters(27))).toBeTrue();
  });
});
