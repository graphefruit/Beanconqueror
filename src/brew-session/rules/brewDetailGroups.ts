import { DetailGroup, detailGroups } from '../../stores/core/detail-groups';
import { BrewFieldKey, BrewFieldLayout } from './brewFieldLayout';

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
 * A value of the brew details: a field of the layout, or a part shown with
 * one (the burrs with the grind size) or without a parameter of its own
 * (the machine, the aromas, the cupping).
 */
export type BrewDetailKey =
  | Exclude<BrewFieldKey, 'blocks' | 'bean_age'>
  | 'machine'
  | 'burr'
  | 'flavors'
  | 'cupping'
  | 'cupping_note';

/** What the brew details know of the brew. */
export interface BrewDetailFacts {
  readonly severalBeans: boolean;
  /** A Sanremo YOU ran the brew: the block of the machine is shown. */
  readonly machine: boolean;
  readonly graph: boolean;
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
    ['method_of_preparation', 'method_of_preparation_tool', 'water', 'vessel'],
  ],
  ['note', ['note']],
  ['photos', ['attachments']],
];

/**
 * The groups of the brew details: recipe, the machine of a Sanremo brew and
 * the graph, grinding, result, equipment, note and photos, each value at a
 * fixed place; the order the user set applies to the form only. A value is
 * shown when the layout shows its field (`brewFieldLayout`, the switches of
 * the settings or of the preparation) and the brew has it. The ratio needs
 * the dose and a quantity, the burrs the grind size; the beans are a group
 * only for several, one bean names the head. Aromas and cupping have no
 * switch and show when the brew has them; the machine shows even without
 * values, as the brew ran on it.
 */
export function brewDetailGroups(
  layout: BrewFieldLayout,
  brew: BrewDetailFacts,
): DetailGroup<BrewDetailGroupId, BrewDetailKey>[] {
  const fields = new Set<BrewFieldKey>(layout);
  const quantity =
    fields.has('brew_quantity') || fields.has('brew_beverage_quantity');
  const switchedOn = (key: BrewDetailKey): boolean => {
    switch (key) {
      case 'machine':
        return brew.machine;
      case 'graph':
        return brew.graph;
      case 'bean_type':
        return brew.severalBeans && fields.has(key);
      case 'brew_ratio':
        return fields.has('grind_weight') && quantity;
      case 'burr':
        return fields.has('grind_size');
      case 'flavors':
      case 'cupping':
      case 'cupping_note':
        return true;
      default:
        return fields.has(key);
    }
  };
  return detailGroups(
    GROUPS,
    (key) =>
      switchedOn(key) &&
      (key === 'machine' || key === 'graph' || brew.has(key)),
  );
}
