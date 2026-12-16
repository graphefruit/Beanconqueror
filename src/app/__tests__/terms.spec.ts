import de from '../../assets/i18n/de.json';
import en from '../../assets/i18n/en.json';

function text(dict: unknown, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (value, part) => (value as Record<string, unknown> | undefined)?.[part],
      dict,
    );
}

/** The names decided for the fields and pages the whole app shares. */
const TERMS: readonly [key: string, de: string, en: string][] = [
  ['BREW_INFORMATION_BREW_RATIO', 'Brühverhältnis', 'Brew ratio'],
  ['PAGE_HELPER_BREW_RATIO', 'Brühverhältnis', 'Brew ratio'],
  ['BREW_DATA_GRIND_WEIGHT', 'Dosis (g)', 'Dose (g)'],
  ['BREW_CARD_GRIND_WEIGHT', 'Dosis', 'Dose'],
  ['BREW_DATA_BEAN_WEIGHT_IN', 'Bohnenmenge (g)', 'Bean weight (g)'],
  ['BREW_DATA_BREW_BEVERAGE_QUANTITY', 'Getränkemenge', 'Beverage quantity'],
  ['BREW_DATA_TIME', 'Brühzeit', 'Brew time'],
  ['ADD_BREW', 'Neue Brühung', 'New brew'],
  [
    'A11Y.IGNORE_SCALE_WEIGHT',
    'Gewicht der Waage ignorieren',
    'Ignore scale weight',
  ],
  ['BREW_DATA_PRESSURE_PROFILE', 'Brühprofil', 'Brew profile'],
  ['FROZEN_BEANS', 'Gefroren', 'Frozen'],
  ['PAGE_BEANS_LIST_OBTAINABLE', 'Vorrätig', 'In stock'],
  [
    'ROASTING_SECTION.BEAN.OUTSIDE_TEMPERATURE',
    'Raumtemperatur',
    'Room temperature',
  ],
  ['CUPPING_SCORE_BRIGHTNESS', 'Säure', 'Brightness'],
];

/** Words the decided names replace; none of them may stay in German. */
const OLD_WORDS = [
  /Brührate/,
  /\(gr\)/,
  /Beziehbar/,
  /Wettertemperatur/,
  // A new brew is titled "Neue Brühung", also for espresso.
  /^(Brühung|Bezug) hinzufügen$/,
];

function strings(dict: unknown): string[] {
  if (typeof dict === 'string') return [dict];
  if (Array.isArray(dict)) return dict.flatMap(strings);
  if (dict && typeof dict === 'object') {
    return Object.values(dict).flatMap(strings);
  }
  return [];
}

describe('the names of shared fields', () => {
  for (const [key, german, english] of TERMS) {
    it(`calls ${key} "${german}" and "${english}"`, () => {
      expect(text(de, key)).toBe(german);
      expect(text(en, key)).toBe(english);
    });
  }

  it('keeps none of the replaced words in German', () => {
    const left = strings(de).filter((value) =>
      OLD_WORDS.some((word) => word.test(value)),
    );
    expect(left).toEqual([]);
  });
});
