import { ICupping } from '../../../interfaces/cupping/iCupping';
import {
  completeCupping,
  cuppingChartValues,
  cuppingScore,
  FlavorEntry,
  pickedFlavors,
  searchedFlavors,
  ShownFlavor,
  translatedFlavors,
} from '../cupping-rules';

const CUPPING: ICupping = {
  dry_fragrance: 7.5,
  wet_aroma: 7,
  brightness: 6.5,
  flavor: 8,
  body: 6,
  finish: 7.2,
  sweetness: 6.8,
  clean_cup: 7,
  complexity: 6.5,
  uniformity: 8.5,
  cuppers_correction: 4.5,
  notes: 'Juicy',
};

describe('cupping rules', () => {
  it('scores the sum of all eleven values, the correction included', () => {
    expect(cuppingScore(CUPPING)).toBe(75.5);
  });

  it('rounds the score to two decimals without float noise', () => {
    expect(
      cuppingScore({ ...completeCupping({}), body: 0.1, flavor: 0.2 }),
    ).toBe(0.3);
  });

  it('scores 0 when a stored value is no number', () => {
    const stored: ICupping = JSON.parse('{"body": "dark"}');
    expect(cuppingScore({ ...CUPPING, ...stored })).toBe(0);
  });

  it('gives the radar its ten axes without the correction', () => {
    expect(cuppingChartValues(CUPPING)).toEqual([
      7.5, 7, 6.5, 8, 6, 7.2, 6.8, 7, 6.5, 8.5,
    ]);
  });

  it('fills values missing from stored data with 0 and keeps the rest', () => {
    const empty = completeCupping(undefined);
    expect(Object.keys(empty).sort()).toEqual(Object.keys(CUPPING).sort());
    expect(cuppingChartValues(empty)).toEqual(Array(10).fill(0));
    expect(empty.cuppers_correction).toBe(0);
    expect(empty.notes).toBe('');
    expect(completeCupping({ body: 3, notes: 'Dark' })).toEqual(
      jasmine.objectContaining({ body: 3, notes: 'Dark', flavor: 0 }),
    );
    expect(completeCupping(CUPPING)).toEqual(CUPPING);
  });
});

describe('aroma rules', () => {
  const WHEEL: FlavorEntry[] = [
    {
      value: 1,
      label: 'FRUIT',
      color: '#f00',
      text: '#fff',
      children: [
        {
          value: 2,
          label: 'CITRUS',
          color: '#ff0',
          text: '#000',
          children: [
            { value: 3, label: 'LEMON', color: '#ff0', text: '#000' },
            { value: 4, label: 'LIME', color: '#0f0', text: '#000' },
          ],
        },
        {
          value: 5,
          label: 'BERRY',
          color: '#f0f',
          text: '#000',
          children: [{ value: 6, label: 'APPLE', color: '#0f0', text: '#000' }],
        },
      ],
    },
    {
      value: 7,
      label: 'NUTTY',
      color: '#a50',
      text: '#fff',
      children: [],
    },
  ];
  const NAMES: Record<string, string> = {
    FRUIT: 'Fruit',
    CITRUS: 'Citrus',
    LEMON: 'Lemon',
    LIME: 'Lime',
    BERRY: 'Berry',
    APPLE: 'Apple',
    NUTTY: 'Nutty',
  };
  const wheel = () => translatedFlavors(WHEEL, (key) => NAMES[key]);

  /** The labels shown, depth first. */
  const shown = (flavors: readonly ShownFlavor[]): string[] =>
    flavors.flatMap((flavor) =>
      flavor.display ? [flavor.translatedLabel, ...shown(flavor.children)] : [],
    );

  it('translates the wheel and shows every aroma', () => {
    const flavors = wheel();
    expect(shown(flavors)).toEqual([
      'Fruit',
      'Citrus',
      'Lemon',
      'Lime',
      'Berry',
      'Apple',
      'Nutty',
    ]);
    expect(flavors[0].children[0].children[0].children).toEqual([]);
    expect(WHEEL[0]).not.toEqual(jasmine.objectContaining({ display: true }));
  });

  it('shows all aromas without search text', () => {
    const flavors = wheel();
    expect(searchedFlavors(flavors, '  ')).toBe(flavors);
  });

  it('shows a found aroma with the aromas above it, ignoring case', () => {
    expect(shown(searchedFlavors(wheel(), ' aPPle '))).toEqual([
      'Fruit',
      'Berry',
      'Apple',
    ]);
  });

  it('shows a found group without its sub-aromas that do not match', () => {
    expect(shown(searchedFlavors(wheel(), 'citr'))).toEqual([
      'Fruit',
      'Citrus',
    ]);
    expect(shown(searchedFlavors(wheel(), 'nut'))).toEqual(['Nutty']);
    expect(shown(searchedFlavors(wheel(), 'coffee'))).toEqual([]);
  });

  it('hands back the ticked aromas and the own aromas with the typed one', () => {
    const selected = { 3: true, 4: false, 6: true };
    const custom = ['Cherry'];
    const picked = pickedFlavors(selected, custom, 'Plum');
    expect(picked).toEqual({
      predefined_flavors: { 3: true, 6: true },
      custom_flavors: ['Cherry', 'Plum'],
    });
    expect(pickedFlavors(selected, custom, '').custom_flavors).toEqual([
      'Cherry',
    ]);
    // The inputs stay as they were.
    expect(selected).toEqual({ 3: true, 4: false, 6: true });
    expect(custom).toEqual(['Cherry']);
  });
});
