import { Water } from '../../../classes/water/water';
import { WATER_TYPES } from '../../../enums/water/waterTypes';
import { WATER_UNIT_TDS } from '../../../enums/water/waterUnitTds';
import {
  tdsUnit,
  waterIcon,
  waterLists,
  waterPicture,
  watersByName,
} from '../water-rules';

describe('waterLists', () => {
  // Stored data may lack a name or have no boolean as `finished`.
  const water = (name: string | undefined, finished: unknown) =>
    ({ name, finished }) as { name: string; finished: boolean };

  it('splits current and archived waters, each by name in the order of the language', () => {
    const stored = [
      water('Zisterne', true),
      water('Tap water', false),
      water('Öko-Quelle', false),
      water('Bottled water', false),
      water('alpine', true),
    ];

    const lists = waterLists(stored);

    expect(lists.open.map((entry) => entry.name)).toEqual([
      'Bottled water',
      'Öko-Quelle',
      'Tap water',
    ]);
    expect(lists.archive.map((entry) => entry.name)).toEqual([
      'alpine',
      'Zisterne',
    ]);
    expect(stored[0].name).toBe('Zisterne');
  });

  it('counts a water as archived whenever finished is truthy, and keeps equal names in stored order', () => {
    const first = water('Same', undefined);
    const second = water('Same', 0);

    const lists = waterLists([
      water('Odd', 1),
      first,
      second,
      water(undefined, false),
    ]);

    expect(lists.open).toEqual([water(undefined, false), first, second]);
    expect(lists.open[1]).toBe(first);
    expect(lists.open[2]).toBe(second);
    expect(lists.archive.map((entry) => entry.name)).toEqual(['Odd']);
  });
});

describe('watersByName', () => {
  it('gives a copy by name in the order of the language', () => {
    const stored = [{ name: 'Tap' }, { name: 'Öko' }, { name: 'bottled' }];

    expect(watersByName(stored).map((entry) => entry.name)).toEqual([
      'bottled',
      'Öko',
      'Tap',
    ]);
    expect(stored[0].name).toBe('Tap');
  });
});

describe('waterIcon', () => {
  it('gives the icon of every water type, the outline of a drop for a custom or unknown one', () => {
    const icons = Object.values(WATER_TYPES).map((type) => waterIcon(type));

    expect(icons).toEqual([
      'water-outline',
      'beanconqueror-third-wave-water-classic-light-roast-profile',
      'beanconqueror-third-wave-water-medium-roast-profile',
      'beanconqueror-third-wave-water-dark-roast-profile',
      'beanconqueror-third-wave-water-espresso-machine-profile',
      'beanconqueror-third-wave-water-cold-brew-profile',
      'beanconqueror-third-wave-water-low-acid-profile',
      'beanconqueror-pure-coffee-water',
      'water-outline',
      'water-outline',
    ]);
    expect(waterIcon(undefined)).toBe('water-outline');
  });

  it('is what a Water gives for its own type and for another one', () => {
    const water = new Water();
    water.type = WATER_TYPES.PURE_COFFEE_WATER;

    expect(water.getIcon()).toBe('beanconqueror-pure-coffee-water');
    expect(water.getIcon(WATER_TYPES.CUSTOM_WATER)).toBe('water-outline');
  });
});

describe('waterPicture', () => {
  const drawing = 'beanconqueror-water';

  it('shows the drawing of water for custom water and the packing of a profile over it', () => {
    expect(waterPicture(WATER_TYPES.CUSTOM_WATER)).toEqual({ icon: drawing });
    expect(waterPicture(WATER_TYPES.EMPIRICAL_WATER_GLACIAL)).toEqual({
      icon: drawing,
      image: 'assets/img/empirical_water_glacial.png',
    });
    // The packings of the recipes embed photos of up to 1.4 MB: as an
    // <img>, not drawn as an icon into every row.
    expect(waterPicture(WATER_TYPES.THIRD_WAVE_WATER_LOW_ACID_PROFILE)).toEqual(
      {
        icon: drawing,
        image:
          'assets/custom-ion-icons/beanconqueror-third-wave-water-low-acid-profile.svg',
      },
    );
    expect(waterPicture(WATER_TYPES.PURE_COFFEE_WATER)).toEqual({
      icon: drawing,
      image: 'assets/custom-ion-icons/beanconqueror-pure-coffee-water.svg',
    });
  });

  it('shows the drawing for an unknown or missing type, as from a newer app', () => {
    expect(waterPicture(undefined)).toEqual({ icon: drawing });
    expect(waterPicture('NEW_WATER' as WATER_TYPES)).toEqual({
      icon: drawing,
    });
  });

  it('finds the picture of every water type among the assets', async () => {
    for (const type of Object.values(WATER_TYPES)) {
      const { icon, image } = waterPicture(type);
      for (const file of [`assets/custom-ion-icons/${icon}.svg`, image]) {
        if (file) {
          const response = await fetch(`/${file}`, { method: 'HEAD' });
          expect(response.ok).withContext(file).toBeTrue();
        }
      }
    }
  });
});

describe('tdsUnit', () => {
  it('shows the stored key of the TDS unit as its text', () => {
    expect(tdsUnit(new Water())).toBe(WATER_UNIT_TDS.PPM);
    expect(tdsUnit(new Water())).toBe('ppm');
  });
});
