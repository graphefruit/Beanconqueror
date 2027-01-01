import { DetailGroup, detailGroups } from '../core/detail-groups';
import type { BrewFieldKey } from './brew-fields';

/** The groups of the brew details, in the order they are shown. */
export type BrewDetailGroupId =
  | 'beans'
  | 'recipe'
  | 'machine'
  | 'graph'
  | 'grind'
  | 'result'
  | 'equipment'
  | 'note'
  | 'photos';

/**
 * A value of the brew details: a field of the brew, or a part shown with one
 * (the burrs with the grind size) or without a switch of its own (the machine,
 * the aromas, the cupping, the app a brew was handed over by).
 */
export type BrewDetailKey =
  | BrewFieldKey
  | 'graph'
  | 'machine'
  | 'burr'
  | 'flavors'
  | 'cupping'
  | 'cupping_note'
  | 'source';

/** What the brew details know of the brew. */
export interface BrewDetailFacts {
  /** A Sanremo YOU ran the brew: the block of the machine is shown. */
  readonly machine: boolean;
  readonly graph: boolean;
  /** The switch of the method: no form is without it, but an older version could turn it off. */
  readonly method: boolean;
  /** Whether the brew has a value for `key`. */
  readonly has: (key: BrewDetailKey) => boolean;
}

const GROUPS: readonly (readonly [
  BrewDetailGroupId,
  readonly BrewDetailKey[],
])[] = [
  ['beans', ['bean_type']],
  [
    'recipe',
    [
      'grind_weight',
      'brew_quantity',
      'brew_ratio',
      'brew_time',
      'brew_temperature',
      'calculated_coffee_brew_time',
      'brew_temperature_time',
      'coffee_blooming_time',
      'coffee_first_drip_time',
      'brew_beverage_quantity',
      'pressure_profile',
    ],
  ],
  ['machine', ['machine']],
  ['graph', ['graph']],
  [
    'grind',
    [
      'mill',
      'grind_size',
      'burr',
      'mill_speed',
      'mill_feed',
      'mill_timer',
      'bean_weight_in',
    ],
  ],
  [
    'result',
    [
      'rating',
      'tds',
      'calculated_extraction_yield',
      'coffee_type',
      'coffee_concentration',
      'flavors',
      'cupping',
      'cupping_note',
    ],
  ],
  [
    'equipment',
    [
      'method_of_preparation',
      'method_of_preparation_tool',
      'water',
      'vessel',
      'source',
    ],
  ],
  ['note', ['note']],
  ['photos', ['attachments']],
];

/**
 * The groups of the brew details: beans, recipe, the machine of a Sanremo
 * brew and the graph, grinding, result, equipment, note and photos, each
 * value at a fixed place; the order the user set applies to the form only.
 * A value is shown when its field is one of `fields` (`shownFields()`: the
 * switches of the settings or of the preparation) and the brew has it. The
 * burrs go by the grind size. Aromas, cupping and source show whenever the brew
 * has them; the machine shows even without values, as the brew ran on it.
 */
export function brewDetailGroups(
  fields: readonly BrewFieldKey[],
  brew: BrewDetailFacts,
): DetailGroup<BrewDetailGroupId, BrewDetailKey>[] {
  const switchedOn = new Set<BrewDetailKey>(fields);
  const isShown = (key: BrewDetailKey): boolean => {
    switch (key) {
      case 'machine':
        return brew.machine;
      case 'graph':
        return brew.graph;
      case 'method_of_preparation':
        return brew.method;
      case 'burr':
        return switchedOn.has('grind_size');
      case 'flavors':
      case 'cupping':
      case 'cupping_note':
      case 'source':
        return true;
      default:
        return switchedOn.has(key);
    }
  };
  return detailGroups(
    GROUPS,
    (key) => isShown(key) && (key === 'graph' || brew.has(key)),
  );
}
