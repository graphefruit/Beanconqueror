import { WATER_TYPES } from '../../enums/water/waterTypes';
import { WATER_UNIT_TDS } from '../../enums/water/waterUnitTds';
import { IWater } from '../../interfaces/water/iWater';
import { ListSegment } from '../core/archive-list';
import { TypePicture } from '../core/list-picture';
import { DeepReadonly } from '../core/read-only';

/** Rules about waters for new code, as pure functions of store data. */

type WaterFields<K extends keyof IWater> = Pick<DeepReadonly<IWater>, K>;

/** A copy of the waters by name in the order of the language. */
export function watersByName<W extends WaterFields<'name'>>(
  waters: readonly W[],
): W[] {
  return [...waters].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
}

/**
 * The current and the archived waters, each by name in the order of the
 * language, for the water page and the water chooser. The chooser used to
 * show the shared legacy list, which the water page sorted in place. Unlike
 * the grinders, a water counts as archived whenever `finished` is truthy, as
 * the page has always done.
 */
export function waterLists<W extends WaterFields<'name' | 'finished'>>(
  waters: readonly W[],
): Record<ListSegment, W[]> {
  const byName = watersByName(waters);
  return {
    open: byName.filter((water) => !water.finished),
    archive: byName.filter((water) => !!water.finished),
  };
}

/** The packings of the recipes of water, by type. */
const RECIPE_ICONS: Partial<Record<WATER_TYPES, string>> = {
  [WATER_TYPES.THIRD_WAVE_WATER_CLASSIC_LIGHT_ROAST_PROFILE]:
    'beanconqueror-third-wave-water-classic-light-roast-profile',
  [WATER_TYPES.THIRD_WAVE_WATER_MEDIUM_ROAST_PROFILE]:
    'beanconqueror-third-wave-water-medium-roast-profile',
  [WATER_TYPES.THIRD_WAVE_WATER_DARK_ROAST_PROFILE]:
    'beanconqueror-third-wave-water-dark-roast-profile',
  [WATER_TYPES.THIRD_WAVE_WATER_ESPRESSO_MACHINE_PROFILE]:
    'beanconqueror-third-wave-water-espresso-machine-profile',
  [WATER_TYPES.THIRD_WAVE_WATER_COLD_BREW_PROFILE]:
    'beanconqueror-third-wave-water-cold-brew-profile',
  [WATER_TYPES.THIRD_WAVE_WATER_LOW_ACID_PROFILE]:
    'beanconqueror-third-wave-water-low-acid-profile',
  [WATER_TYPES.PURE_COFFEE_WATER]: 'beanconqueror-pure-coffee-water',
};

/** The icon of a water type in the old screens; others have a drop outline. */
export function waterIcon(type: WATER_TYPES | undefined): string {
  return (type && RECIPE_ICONS[type]) ?? 'water-outline';
}

/**
 * The picture of a water type on its tile, over the drawing of water: the
 * packing of a recipe or of an empirical water. The packings of the recipes
 * embed photos of up to 1.4 MB, so they are pictures, not icons, which would
 * copy them into every row.
 */
export function waterPicture(type: WATER_TYPES | undefined): TypePicture {
  const icon = 'beanconqueror-water';
  const recipe = type && RECIPE_ICONS[type];
  if (recipe) {
    return { icon, image: `assets/custom-ion-icons/${recipe}.svg` };
  }
  if (type?.startsWith('EMPIRICAL')) {
    return { icon, image: `assets/img/${type.toLowerCase()}.png` };
  }
  return { icon };
}

/** The unit of the TDS as the details show it, like "ppm". */
export function tdsUnit(water: WaterFields<'tds_type'>): string | undefined {
  return WATER_UNIT_TDS[
    water.tds_type as unknown as keyof typeof WATER_UNIT_TDS
  ];
}
