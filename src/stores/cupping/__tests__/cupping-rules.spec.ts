import {
  FlavorEntry,
  flavorHits,
  pickedFlavors,
  ShownFlavor,
  translatedFlavors,
} from '../cupping-rules';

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

  it('finds aromas of every level with the groups above them, ignoring case and accents', () => {
    expect(
      flavorHits(wheel(), 'LÍ').map((hit) => [
        hit.flavor.translatedLabel,
        hit.path,
      ]),
    ).toEqual([['Lime', 'Fruit › Citrus']]);
    expect(
      flavorHits(wheel(), 'fru').map((hit) => hit.flavor.translatedLabel),
    ).toEqual(['Fruit']);
    expect(flavorHits(wheel(), ' ')).toEqual([]);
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
