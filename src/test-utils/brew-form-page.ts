import type { BrewFlow } from '../classes/brew/brewFlow';
import type { BrewBarAction } from '../interfaces/brew/brew-bar';
import type { IBrew } from '../interfaces/brew/iBrew';

/** What a harness taps in the bar below the form. */
export type BarTap = Extract<
  BrewBarAction,
  'start' | 'finish' | 'reset' | 'save'
>;

/**
 * The form of a brew that is open, for what a harness cannot do there by the
 * names of fields and buttons. A form that is built anew brings its own.
 */
export interface BrewFormPage {
  /** The form alone, also while the live view lies over it. */
  readonly element: HTMLElement;
  /** It has filled itself in. */
  filled(): boolean;
  /** The brew as it stands in the form. */
  brew(): Readonly<IBrew>;
  /** When the brew was made, as the form shows it: ISO. */
  madeAt(): string;

  /** What can be tapped now: the live view while it lies over the form, else the form. */
  front(): HTMLElement;
  liveViewOpen(): boolean;
  /** The names of the values the live view shows beside the time. */
  liveValues(): string[];

  /** Puts a graph into the form, as a connected scale does. */
  record(flow: BrewFlow): void;
  /** Taps a button of the bar, or where the form has it instead. */
  press(action: BarTap): void;
  /** The brew runs. */
  runs(): boolean;
  /** Taps "Save"; resolves once the form is done with the brew, or could not store it. */
  save(): Promise<void>;
}
