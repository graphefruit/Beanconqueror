import type { BrewState } from '../../brew-session/brew-session';
import type { MeasureSources } from '../../brew-session/rules/measure-sources';
import type { DraftField } from './brew-draft';
import { isOfParts } from './brew-draft-rules';
import { BREW_FIELDS, type BrewFieldKey, type FieldTool } from './brew-fields';
import type { FieldState, FieldViewFacts } from './field-view';

/**
 * What can be done with a field of a brew now, as pure functions: whether it can be changed,
 * and which of its tools help with that.
 */

/** What comes out of a filter runs onto the second cell of its scale. */
export function weigherOfBeverage({
  kind,
  weight,
  secondWeight,
}: MeasureSources): 'machine' | 'scale' | null {
  return kind.espresso ? weight : secondWeight;
}

/** Whether a scale has weighed this very brew: an amount that is stored was measured, too. */
export function isWeighed(
  key: BrewFieldKey,
  { shown, state }: FieldViewFacts,
): boolean {
  return (
    BREW_FIELDS[key].kind === 'amount' &&
    shown.from[key as DraftField] === 'measured' &&
    state.phase === 'done' &&
    state.shot.stoppedBy !== null
  );
}

/** Whether the clock or a scale of the brew measures a field right now. */
export function isMeasuredNow(
  key: BrewFieldKey,
  { state, sources }: FieldViewFacts,
): boolean {
  switch (key) {
    case 'brew_time':
      return (
        state.phase === 'running' ||
        (state.phase === 'waiting' && state.for === 'machine')
      );
    case 'brew_beverage_quantity':
      return state.phase === 'running' && weigherOfBeverage(sources) !== null;
    default:
      return false;
  }
}

/** What a brew is begun with. */
const SETUP: ReadonlySet<BrewFieldKey> = new Set<BrewFieldKey>([
  'bean_type',
  'method_of_preparation',
  'mill',
]);

/** While the brew runs a key of its bar sets these. */
const MARKS: ReadonlySet<BrewFieldKey> = new Set<BrewFieldKey>([
  'coffee_blooming_time',
  'coffee_first_drip_time',
]);

/** From the tap on "Start" to the end of the shot. */
export function isUnderWay({ phase }: Pick<BrewState, 'phase'>): boolean {
  return phase !== 'before' && phase !== 'done';
}

export function fieldState(
  key: BrewFieldKey,
  facts: FieldViewFacts,
): FieldState {
  const { state, shown, nothingToChoose, ticking } = facts;
  if (nothingToChoose.has(key) || (SETUP.has(key) && isUnderWay(state))) {
    return 'locked';
  }
  if (isMeasuredNow(key, facts) || ticking.has(key)) {
    return 'runs';
  }
  const isToRead =
    BREW_FIELDS[key].kind === 'computed' ||
    // What several beans add up to.
    isOfParts(key as DraftField, shown.values) ||
    (MARKS.has(key) && state.phase === 'running');
  return isToRead ? 'readonly' : 'open';
}

type Usable = (
  facts: FieldViewFacts,
  field: { readonly key: BrewFieldKey; readonly text: string },
) => boolean;

/** Once there is a result, or before a brew that nobody is going to weigh. */
const forResult: Usable = ({ state, sources }) =>
  state.phase === 'done' ||
  (state.phase === 'before' && sources.weight === null);

const untilDone: Usable = ({ state }) => state.phase !== 'done';

/** What comes out is only taken from the scale where the brew does not weigh it by itself. */
const fromScale: Usable = (facts, { key }) => {
  const { state, sources, inReach } = facts;
  const isBeverage = key === 'brew_beverage_quantity';
  const isMissing =
    state.phase === 'before'
      ? !isBeverage || weigherOfBeverage(sources) === null
      : state.phase === 'done' && isBeverage && !isWeighed(key, facts);
  return inReach.scale && isMissing;
};

/** When each tool can be used, at a field that can be changed or is worked out. */
const USABLE: Readonly<Record<FieldTool, Usable>> = {
  scale: fromScale,
  refractometer: ({ state, inReach }) =>
    inReach.refractometer && state.phase === 'done',
  brixCalculator: forResult,
  amountCalculator: forResult,
  extractionChart: (_facts, { text }) => text !== '',
  lastGrinds: untilDone,
  grindHistory: untilDone,
  anotherBean: () => true,
  grinderSetup: () => true,
  link: (_facts, { text }) => /^https?:/i.test(text),
  now: ({ entry }) => entry.at !== undefined && !entry.stored,
};

/** The tools of a field with this text that can be used now. */
export function fieldTools(
  key: BrewFieldKey,
  text: string,
  facts: FieldViewFacts,
): readonly FieldTool[] {
  const { kind, tools = [] } = BREW_FIELDS[key];
  return kind === 'computed' || fieldState(key, facts) === 'open'
    ? tools.filter((tool) => USABLE[tool](facts, { key, text }))
    : [];
}
