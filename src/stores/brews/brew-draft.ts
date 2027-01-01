import type { BREW_QUANTITY_TYPES_ENUM } from '../../enums/brews/brewQuantityTypes';
import type { IBrew } from '../../interfaces/brew/iBrew';
import type { IBrewParameter } from '../../interfaces/parameter/iBrewParameter';
import type { BrewRef } from './brew-prefill-index';
import type { BrewRule, PrefillRule } from './prefill-rules';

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
  mill_feed: ['mill_feed'],
  mill_timer: ['mill_timer', 'mill_timer_milliseconds'],
  bean_weight_in: ['bean_weight_in'],
  pressure_profile: ['pressure_profile'],
  brew_temperature: ['brew_temperature'],
  brew_temperature_time: [
    'brew_temperature_time',
    'brew_temperature_time_milliseconds',
  ],
  brew_time: ['brew_time', 'brew_time_milliseconds'],
  // Before the water, which a new brew only gets where it has no target.
  target_weight: ['target_weight', 'target_ratio'],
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
  mill_feed: 0,
  mill_timer: 0,
  mill_timer_milliseconds: 0,
  bean_weight_in: 0,
  pressure_profile: '',
  brew_temperature: 0,
  brew_temperature_time: 0,
  brew_temperature_time_milliseconds: 0,
  brew_time: 0,
  brew_time_milliseconds: 0,
  target_weight: 0,
  target_ratio: 0,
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

/**
 * The rule that found a value, and the brew it found it in; 'repeated' and
 * 'chosen' where the user has named the brew.
 */
export interface BrewSource extends BrewRef {
  readonly rule:
    | 'repeated'
    | 'chosen'
    /** The newest brew that has a target, which can be another one than the last. */
    | 'last-with-target'
    | BrewRule
    | PrefillRule;
}

export type PrefillSource =
  | BrewSource
  /** The vessel used last with the preparation, whatever the last brew had. */
  | { readonly rule: 'vessel-of-preparation' };

/** What goes into a field; 'emptied' once the user has cleared it, as 0 is a value. */
export type FieldContent = Readonly<Partial<DraftValues>> | 'emptied';

/** What a grind setting goes by: with others it means nothing. */
export type GrindGround = Pick<
  DraftValues,
  'mill' | 'mill_burr' | 'method_of_preparation'
>;

/** Where a value comes from: an earlier brew, the user, or a device. */
export type Origin = (
  | ({ readonly kind: 'prefilled' } & PrefillSource)
  | {
      readonly kind: 'own';
      /** The user has cleared the field, which stays as it is like any own value. */
      readonly emptied?: true;
    }
  | { readonly kind: 'measured' }
  /** What the form started with; only named where there is more to say of it. */
  | { readonly kind: 'initial' }
) & {
  /**
   * What a grind setting was set for. A typed grind size says so at once, any other setting
   * once it stands beside another grinder that it has not followed.
   */
  readonly grindOf?: GrindGround;
};

/** A field without an origin is empty or holds what the form started with. */
export type Origins = Readonly<Partial<Record<DraftField, Origin>>>;

/** What a rule found for a field, to take over or to offer. */
export interface FoundValue {
  readonly values: Readonly<Partial<DraftValues>>;
  readonly source: PrefillSource;
}

/** What a change of bean, preparation, grinder or source did to another field. */
export interface FieldChange {
  readonly field: DraftField;
  /**
   * 'changed' or 'emptied' with the choice, 'dropped' because the form does not
   * show it any more, or 'kept' because the user or a device entered it while
   * the choice would have brought another value.
   */
  readonly became: 'changed' | 'emptied' | 'dropped' | 'kept';
  readonly before: Readonly<Partial<DraftValues>>;
  readonly after: Readonly<Partial<DraftValues>>;
  /** What the field could get instead; only for a value the user entered. */
  readonly suggestion?: FoundValue;
}

/** The last change of bean, preparation, grinder or source, to show and to undo it. */
export interface DraftChange {
  /**
   * What was chosen; `before` still holds the old choice. The 'source' is the
   * earlier brew that the values are taken from.
   */
  readonly of: 'bean_type' | 'method_of_preparation' | 'mill' | 'source';
  /**
   * The earlier brew that the recipe was looked up in: what is empty there was emptied. Left out
   * where there is none, or nothing is filled in.
   */
  readonly from?: BrewSource;
  /** Empty when nothing followed the choice. */
  readonly fields: readonly FieldChange[];
  /** What was entered since then. */
  readonly entered: readonly DraftField[];
  /** With the change before this one, so that both can be undone in turn. */
  readonly before: BrewDraft;
}

export interface BrewDraft {
  /** In a stored brew ('edit') only the accessories follow a change. */
  readonly entry: 'new' | 'repeat' | 'edit';
  readonly values: Readonly<DraftValues>;
  readonly origins: Origins;
  /** Set once the brew has started: its values are those of this brew then. */
  readonly brewed?: boolean;
  readonly change?: DraftChange;
}
