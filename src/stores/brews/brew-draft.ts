import type { BREW_QUANTITY_TYPES_ENUM } from '../../enums/brews/brewQuantityTypes';
import type { IBrew } from '../../interfaces/brew/iBrew';
import type { IBrewParameter } from '../../interfaces/parameter/iBrewParameter';

/**
 * A brew while it is prepared in a form: what its fields hold and where each
 * value comes from, as plain data.
 */

/** A field of the form, by the name of its switch. */
export type DraftField = keyof IBrewParameter;

const KEYS = {
  bean_type: ['bean', 'bean_parts'],
  method_of_preparation: ['method_of_preparation'],
  mill: ['mill', 'mill_burr'],
  grind_size: ['grind_size'],
  grind_weight: ['grind_weight'],
  mill_speed: ['mill_speed'],
  mill_timer: ['mill_timer', 'mill_timer_milliseconds'],
  bean_weight_in: ['bean_weight_in'],
  pressure_profile: ['pressure_profile'],
  brew_temperature: ['brew_temperature'],
  brew_temperature_time: [
    'brew_temperature_time',
    'brew_temperature_time_milliseconds',
  ],
  brew_time: ['brew_time', 'brew_time_milliseconds'],
  brew_quantity: ['brew_quantity', 'brew_quantity_type'],
  coffee_type: ['coffee_type'],
  coffee_concentration: ['coffee_concentration'],
  coffee_first_drip_time: [
    'coffee_first_drip_time',
    'coffee_first_drip_time_milliseconds',
  ],
  coffee_blooming_time: [
    'coffee_blooming_time',
    'coffee_blooming_time_milliseconds',
  ],
  brew_beverage_quantity: [
    'brew_beverage_quantity',
    'brew_beverage_quantity_type',
  ],
  method_of_preparation_tool: ['method_of_preparation_tools'],
  water: ['water'],
  vessel: ['vessel'],
  tds: ['tds'],
  rating: ['rating'],
  note: ['note'],
} as const satisfies Readonly<Record<DraftField, readonly (keyof IBrew)[]>>;

/** What the fields of a brew hold, as it stores them. */
export type DraftValues = Pick<IBrew, (typeof KEYS)[DraftField][number]>;

/**
 * What a brew stores of each field. What belongs together is one field and is
 * taken over, kept and emptied together: a grinder with its burrs, an amount
 * with its unit, a time with its milliseconds.
 */
export const DRAFT_KEYS: Readonly<
  Record<DraftField, readonly (keyof DraftValues)[]>
> = KEYS;

export const DRAFT_FIELDS = Object.keys(KEYS) as readonly DraftField[];

/** The values of a new brew before anything is entered. */
export const EMPTY_VALUES: Readonly<DraftValues> = {
  bean: '',
  method_of_preparation: '',
  mill: '',
  grind_size: '',
  grind_weight: 0,
  mill_speed: 0,
  mill_timer: 0,
  mill_timer_milliseconds: 0,
  bean_weight_in: 0,
  pressure_profile: '',
  brew_temperature: 0,
  brew_temperature_time: 0,
  brew_temperature_time_milliseconds: 0,
  brew_time: 0,
  brew_time_milliseconds: 0,
  brew_quantity: 0,
  brew_quantity_type: 'GR' as BREW_QUANTITY_TYPES_ENUM,
  coffee_type: '',
  coffee_concentration: '',
  coffee_first_drip_time: 0,
  coffee_first_drip_time_milliseconds: 0,
  coffee_blooming_time: 0,
  coffee_blooming_time_milliseconds: 0,
  brew_beverage_quantity: 0,
  brew_beverage_quantity_type: 'GR' as BREW_QUANTITY_TYPES_ENUM,
  method_of_preparation_tools: [],
  water: '',
  vessel: '',
  tds: 0,
  rating: 0,
  note: '',
};

/** The rule that found a value, and the brew it found it in. */
export type PrefillSource =
  | {
      readonly rule: 'last-brew' | 'repeated';
      /** Uuid of the brew. */
      readonly brew: string;
      /** When it was brewed, in unix seconds. */
      readonly at: number;
    }
  /** The vessel used last with the preparation, whatever the last brew had. */
  | { readonly rule: 'vessel-of-preparation' };

/** Where a value comes from: an earlier brew, the user, or a device. */
export type Origin =
  | ({ readonly kind: 'prefilled' } & PrefillSource)
  | { readonly kind: 'own' }
  | { readonly kind: 'measured' };

/** A field without an origin is empty or holds what the form started with. */
export type Origins = Readonly<Partial<Record<DraftField, Origin>>>;

export interface BrewDraft {
  readonly values: Readonly<DraftValues>;
  readonly origins: Origins;
}
