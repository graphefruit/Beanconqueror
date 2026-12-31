import type { BrewState, Measured } from '../../../brew-session/brew-session';
import { sourcesWith } from '../../../test-utils/sources-with';
import type { DraftValues, Origins } from '../brew-draft';
import type { BrewEntry } from '../brew-entry';
import { shownValues } from '../brew-entry-rules';
import { BREW_FIELDS, type BrewFieldKey } from '../brew-fields';
import type { FieldViewFacts } from '../field-view';
import { draftWith, entryWith, shotWith } from './played-brew';

/** What the rules for the fields of a brew are asked with in their specs. */

export const KEYS = Object.keys(BREW_FIELDS) as BrewFieldKey[];
export const COMPUTED = KEYS.filter(
  (key) => BREW_FIELDS[key].kind === 'computed',
);
/** An espresso is not asked for its water. */
export const OF_ESPRESSO = KEYS.filter((key) => key !== 'brew_quantity');

export const BEFORE: BrewState = { phase: 'before' };
export const RUNNING = {
  phase: 'running',
  startedBy: 'button',
  weightIgnored: false,
} as const satisfies BrewState;
export const DONE: BrewState = { phase: 'done', shot: shotWith({}) };
/** A stored or an imported shot. */
export const LOADED: BrewState = {
  phase: 'done',
  shot: { ...shotWith({}), stoppedBy: null },
};
/** From the tap on "Start" to the end of the brew. */
export const UNDER_WAY: readonly BrewState[] = [
  { phase: 'waiting', for: 'scale' },
  { phase: 'waiting', for: 'machine' },
  { phase: 'starting' },
  RUNNING,
];

/** An espresso on a scale. */
export const WEIGHED = sourcesWith({ scale: true });
export const FILTER_WEIGHED = sourcesWith({ scale: true, espresso: false });

export interface Given extends Partial<
  Omit<FieldViewFacts, 'entry' | 'shown'>
> {
  readonly values?: Partial<DraftValues>;
  readonly from?: Origins;
  readonly entry?: Partial<BrewEntry>;
  readonly measured?: Measured;
}

/** A new espresso without a device, but for what a case says of it. */
export function factsOf({
  values,
  from,
  entry,
  measured = {},
  ...facts
}: Given = {}): FieldViewFacts {
  const whole = entryWith({ draft: draftWith(values, from), ...entry });
  return {
    entry: whole,
    shown: shownValues(whole, measured),
    fields: OF_ESPRESSO,
    state: BEFORE,
    sources: sourcesWith({}),
    workedOut: {},
    chosen: {},
    nothingToChoose: new Set(),
    beans: [],
    ticking: new Set(),
    inReach: { scale: false, refractometer: false },
    ...facts,
  };
}
