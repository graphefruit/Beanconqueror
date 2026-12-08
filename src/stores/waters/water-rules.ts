import { WATER_TYPES } from '../../enums/water/waterTypes';
import { WATER_UNIT_TDS } from '../../enums/water/waterUnitTds';
import { IWater } from '../../interfaces/water/iWater';
import { ListSegment } from '../core/archive-list';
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

/** The name of the icon of a water type; custom water has the drop. */
export function waterIcon(type: WATER_TYPES | undefined): string {
  switch (type) {
    case WATER_TYPES.THIRD_WAVE_WATER_CLASSIC_LIGHT_ROAST_PROFILE:
      return 'beanconqueror-third-wave-water-classic-light-roast-profile';
    case WATER_TYPES.THIRD_WAVE_WATER_MEDIUM_ROAST_PROFILE:
      return 'beanconqueror-third-wave-water-medium-roast-profile';
    case WATER_TYPES.THIRD_WAVE_WATER_DARK_ROAST_PROFILE:
      return 'beanconqueror-third-wave-water-dark-roast-profile';
    case WATER_TYPES.THIRD_WAVE_WATER_ESPRESSO_MACHINE_PROFILE:
      return 'beanconqueror-third-wave-water-espresso-machine-profile';
    case WATER_TYPES.THIRD_WAVE_WATER_COLD_BREW_PROFILE:
      return 'beanconqueror-third-wave-water-cold-brew-profile';
    case WATER_TYPES.THIRD_WAVE_WATER_LOW_ACID_PROFILE:
      return 'beanconqueror-third-wave-water-low-acid-profile';
    case WATER_TYPES.PURE_COFFEE_WATER:
      return 'beanconqueror-pure-coffee-water';
    default:
      return 'water-outline';
  }
}

/** What the card shows of a water type beside its use. */
export type WaterSymbol =
  | { readonly kind: 'icon'; readonly name: string }
  | { readonly kind: 'image'; readonly src: string };

/**
 * The icon of a recipe or the picture of an empirical water for the card; a
 * custom water has none.
 */
export function waterSymbol(
  type: WATER_TYPES | undefined,
): WaterSymbol | undefined {
  if (type === WATER_TYPES.CUSTOM_WATER) {
    return undefined;
  }
  if (type?.startsWith('EMPIRICAL')) {
    return { kind: 'image', src: `assets/img/${type.toLowerCase()}.png` };
  }
  return { kind: 'icon', name: waterIcon(type) };
}

/** The unit of the TDS as the details show it, like "ppm". */
export function tdsUnit(water: WaterFields<'tds_type'>): string | undefined {
  return WATER_UNIT_TDS[
    water.tds_type as unknown as keyof typeof WATER_UNIT_TDS
  ];
}
