import type { BrewState } from '../../brew-session/brew-session';
import type { MeasureSources } from '../../brew-session/rules/measure-sources';
import type { AppText } from '../../interfaces/i18n/appText';
import type { IGrindScale } from '../../interfaces/mill/iMill';
import type { BeanLine } from './bean-line-rules';
import type { BrewEntry } from './brew-entry';
import type { ShownFrom, ShownValues } from './brew-entry-rules';
import type { BrewFieldKey, FieldOfKind, FieldTool } from './brew-fields';
import type { FieldKeyboard, FieldWriting } from './field-text-rules';

/** A field of a brew as its form shows it, and what that follows from, as plain data. */

/** A field as it is shown now. The parts of the form know nothing else of it. */
export interface FieldView {
  readonly key: BrewFieldKey;
  /** The key of its name, without the unit. */
  readonly label: string;
  /** '' for nothing, in whose place a dash stands. */
  readonly text: string;
  /** What the text says, for stars and steppers; -1 is a rating left out on purpose. */
  readonly number?: number;
  readonly unit?: string;
  /** As a screen reader says it, "grams". */
  readonly unitSaid?: string;
  /** What else there is to say, "96.5 g taken off", or why it is locked. */
  readonly note?: string;
  /** What to look at, in amber; it holds nothing up. */
  readonly hint?: string;
  readonly from: ShownFrom | 'computed';
  readonly state: FieldState;
  /** The keyboard that it is typed on; left out where nobody types. */
  readonly keyboard?: FieldKeyboard;
  /** The last choice has changed it, and nobody has typed there since. */
  readonly fresh: boolean;
  /** Those that can be used now. */
  readonly tools: readonly FieldTool[];
  /** Another count with each value that a tool has brought, also with the same one again. */
  readonly taken?: number;
  /** For a moment after a tap on the sign of the scale that had nothing to take: "0 g", or "–". */
  readonly scaleShows?: string;
  /** The refractometer was asked and has not answered yet. */
  readonly isReading?: boolean;
}

export type FieldState =
  | 'open'
  /** A clock or a scale measures it right now, so it is only to read. */
  | 'runs'
  | 'readonly'
  /** A choice that cannot be made now. */
  | 'locked';

/** The fields that are chosen in a sheet. */
export type ChosenField = FieldOfKind<'choice' | 'choices' | 'moment'>;

/** What the fields of one brew follow from, the same for all of them. */
export interface FieldViewFacts {
  readonly entry: BrewEntry;
  /** Nobody has been told yet what the last choice has changed, so nothing is marked as new. */
  readonly isUntold?: boolean;
  /** `shownValues()` of it. */
  readonly shown: ShownValues;
  /** Those that the brew has, see `shownFields()`. */
  readonly fields: readonly BrewFieldKey[];
  /** Both as the brew session tells them. */
  readonly state: BrewState;
  readonly sources: MeasureSources;
  /** By rules of their own from what is shown, as far as there is enough of it. */
  readonly workedOut: Readonly<
    Partial<Record<'calculated_extraction_yield' | 'grams_per_liter', number>>
  >;
  /** What is chosen, as the app names it; left out for what was deleted. */
  readonly chosen: Readonly<Partial<Record<ChosenField, string>>>;
  /** Choices that nobody has set anything up for. */
  readonly nothingToChoose: ReadonlySet<BrewFieldKey>;
  /** Grams of the chosen vessel. */
  readonly vesselWeight?: number;
  /** One for each bean, see `brewBeanLines()`. */
  readonly beans: readonly Pick<BeanLine, 'tooMuch'>[];
  /**
   * The grinder that the grind size was set for, where the brew has another one or other burrs; its
   * name has the burrs in it then, and is left out once it was deleted.
   */
  readonly grindFor?: { readonly name?: string; readonly scale: IGrindScale };
  /** Fields that a clock of their own counts for. */
  readonly ticking: ReadonlySet<BrewFieldKey>;
  /** Devices that hand over a value at a tap, whether they measure the brew or not. */
  readonly inReach: {
    readonly scale: boolean;
    readonly refractometer: boolean;
  };
}

export interface FieldWords extends FieldWriting {
  readonly t: AppText;
}
