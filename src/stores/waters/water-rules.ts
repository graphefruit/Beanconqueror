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

/**
 * The picture of a profile on its tile, over the drawing of water: its
 * packing, made small for lists (V4 K3: 96 px); custom water has none and
 * shows the drawing alone.
 */
export function waterPicture(type: WATER_TYPES | undefined): TypePicture {
  const icon = 'beanconqueror-water';
  const profile = Object.values(WATER_TYPES).find(
    (known) => known === type && known !== WATER_TYPES.CUSTOM_WATER,
  );
  if (!profile) {
    return { icon };
  }
  return {
    icon,
    image: `assets/img/water-presets/${profile.toLowerCase().replaceAll('_', '-')}.png`,
  };
}

/** The unit of the TDS as the details show it, like "ppm". */
export function tdsUnit(water: WaterFields<'tds_type'>): string | undefined {
  return WATER_UNIT_TDS[
    water.tds_type as unknown as keyof typeof WATER_UNIT_TDS
  ];
}
