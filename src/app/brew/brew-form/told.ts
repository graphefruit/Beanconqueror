import type { BrewAction } from '../../../brew-session/brew-session';
import type { DraftField } from '../../../stores/brews/brew-draft';
import type { BrewMarks } from '../../../stores/brews/brew-entry-rules';
import type { BrewDevice } from '../../../stores/brews/device-standing-rules';
import type { TypedField } from '../../../stores/brews/field-text-rules';

/** The sheets and pages that open over the form, by their names in BrewFormSheets. */
export type BrewSheet =
  /** What a brew is made with, each chosen from its list. */
  | 'bean'
  | 'anotherBean'
  | 'method'
  | 'mill'
  | 'water'
  | 'vessel'
  | 'tools'
  /** What the last choice has changed. */
  | 'change'
  /** The earlier brews that the values can come from. */
  | 'sources'
  | 'grindHistory'
  /** Scale and burrs of the grinder. */
  | 'grinderSetup'
  | 'fields'
  | 'machine'
  | 'import'
  | 'webhook'
  /** Corrects the time of a mark, of the bloom or the first drip. */
  | 'mark'
  | 'timeOfDay'
  /** The units of the amounts, and the beverage worked out from its vessel. */
  | 'amounts'
  | 'brix'
  | 'extraction'
  | 'devices'
  | 'connect'
  | 'reference'
  /** The curve of the shot as a whole screen. */
  | 'graph'
  /** Which values and lines the live view shows. */
  | 'view'
  /** "…" of the title row. */
  | 'menu';

/**
 * All that a part of the form can tell. BrewFormActions runs it, so a new part needs no new wire,
 * and another screen can host the same parts. `bean` says which of several, from 0 on.
 */
export type Told =
  /** As a field is left, and only if the text is another one. */
  | {
      readonly do: 'enter';
      readonly field: TypedField;
      readonly text: string;
      readonly bean?: number;
    }
  | {
      readonly do: 'take';
      readonly field: DraftField;
      readonly from: 'scale' | 'refractometer' | 'suggestion' | 'last';
      /** One of the last grind sizes, as it is stored. */
      readonly text?: string;
      readonly bean?: number;
    }
  /** What the brew is to lead to: the weight that ends the shot, or the water of a filter. */
  | { readonly do: 'target'; readonly text: string }
  /** Finer or coarser. */
  | { readonly do: 'step'; readonly by: -1 | 1 }
  | {
      readonly do: 'open';
      readonly sheet: BrewSheet;
      readonly field?: DraftField;
      readonly bean?: number;
    }
  | { readonly do: 'removeBean'; readonly bean: number }
  | {
      readonly do: 'clock';
      readonly field: ClockField;
      readonly press: ClockPress;
    }
  | { readonly do: 'press'; readonly action: BrewAction }
  | {
      readonly do: 'device';
      readonly device: BrewDevice;
      readonly press: 'again' | 'other' | 'connect' | 'disconnect';
    }
  | { readonly do: 'cups'; readonly one: boolean }
  | {
      readonly do: 'mark';
      readonly as: keyof BrewMarks;
      readonly isOn: boolean;
    }
  | {
      readonly do:
        /** Somebody wants to choose what is locked as long as the brew is under way. */
        | 'locked'
        /** Takes the last choice back. */
        | 'undo'
        | 'save'
        | 'close'
        /** Opens the live view. */
        | 'live'
        /** The numbers of the live view give way to its chart, or come back. */
        | 'graphOnly'
        /** Their list has changed. */
        | 'photos'
        /** Opens the page that a profile names. */
        | 'link'
        /** The brew is not to save itself. */
        | 'notYet';
    };

/** The fields whose time a clock of the form can take. */
export type ClockField = 'mill_timer' | 'brew_temperature_time';
export type ClockPress = 'start' | 'pause' | 'reset';

/** What a part tells of one kind. */
export type ToldAs<Do extends Told['do']> = Extract<Told, { readonly do: Do }>;
