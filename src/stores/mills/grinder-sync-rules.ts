import type {
  GrinderLimit,
  GrinderReading,
  SentValue,
} from '../../classes/devices/grinderBluetoothDevice';
import { IGrindScale, IMill } from '../../interfaces/mill/iMill';
import { DeepReadonly } from '../core/read-only';
import { clampGrind, formatGrind, parseGrind } from './grind-scale';
import type { GrinderStanding } from './grinder-link-rules';
import { hasGrinderModel, hasMicronScale } from './grinder-view-rules';
import { hasAdjustableFeed } from './mill-rules';

/**
 * How the values of a brew before its start and those of its Bluetooth grinder follow each
 * other, as pure functions. The form wins: its speed and bean feed are sent, its grind size
 * is a target the user turns to by hand. What is changed at the grinder comes into
 * the form where nothing is left to do for the form.
 */

type Mill = DeepReadonly<IMill>;

export type SyncField = 'grind_size' | 'mill_speed' | 'mill_feed';
export type SentField = Exclude<SyncField, 'grind_size'>;

export const SYNC_FIELDS: readonly SyncField[] = [
  'grind_size',
  'mill_speed',
  'mill_feed',
];

/** What the grinder calls the values that are sent to it. */
export const SENT_AS: Readonly<Record<SentField, SentValue>> = {
  mill_speed: 'speed',
  mill_feed: 'feed',
};

export function isSentField(field: SyncField): field is SentField {
  return field !== 'grind_size';
}

/** A field of the form. */
export interface SyncValue {
  /** Undefined where there is none, or a text that is no setting of the grinder. */
  readonly value?: number;
  readonly isEmpty: boolean;
  /** The user has emptied it, so it is not filled by itself. */
  readonly isCleared: boolean;
  /** The user is at it: nothing comes into it, and nothing goes out. */
  readonly isHeld: boolean;
}

export interface SyncInput {
  /** Left out: not shown, or the grinder does not have it. */
  readonly fields: Readonly<Partial<Record<SyncField, SyncValue>>>;
  /** Left out: not told yet. */
  readonly reading: Readonly<Partial<Record<SyncField, number>>>;
  /** A value without a limit cannot be sent now. */
  readonly limits: Readonly<Partial<Record<SentField, GrinderLimit>>>;
  /** False while a preset is chosen on the grinder; undefined when that is not known. */
  readonly takesValues: boolean | undefined;
  /** The burrs are being turned; the grind size told now is one on the way. */
  readonly isTurning: boolean;
}

interface FieldState {
  /** Where the grinder stood when it last was at rest; missing before it told that. */
  readonly at?: number;
  /** The value of the form that counts, which one being typed does not yet. */
  readonly value?: number;
  /**
   * `same`: form and grinder have the same value. `wanted`: the grinder is to get it.
   * `sending`: on its way; `sent`: written, but not told by the grinder yet. `refused`: it
   * was written in vain. `none`: the form has no value for the grinder.
   */
  readonly stand: 'none' | 'same' | 'wanted' | 'sending' | 'sent' | 'refused';
  /** Sent last and not told by the grinder yet, also where the form has changed since. */
  readonly sent?: number;
}

export type SyncState = Readonly<Partial<Record<SyncField, FieldState>>>;

/** What follows from an event; the service carries it out. */
export interface SyncStep {
  readonly state: SyncState;
  readonly put?: Readonly<Partial<Record<SyncField, number>>>;
  readonly send?: Readonly<Partial<Record<SentField, number>>>;
  /** The user has turned the grinder to the grind size of the form. */
  readonly reached?: true;
}

/** The values of a brew that `mill` shares with its grinder, of those that are `shown`. */
export function takesPart(
  mill: Mill,
  shown: ReadonlySet<SyncField>,
): readonly SyncField[] {
  const isAble: Readonly<Record<SyncField, boolean>> = {
    grind_size: hasMicronScale(mill),
    mill_speed: mill.has_adjustable_speed === true,
    mill_feed: hasAdjustableFeed(mill),
  };
  return SYNC_FIELDS.filter((field) => shown.has(field) && isAble[field]);
}

/**
 * The value of a form as it compares with the grinder; takes whatever old data hold. A
 * grind size beyond the scale is one only where the grinder itself `standsAt` it.
 */
export function formValue(
  field: SyncField,
  raw: unknown,
  scale: IGrindScale,
  standsAt?: number,
): Pick<SyncValue, 'value' | 'isEmpty'> {
  const text =
    typeof raw === 'string' || typeof raw === 'number'
      ? String(raw).trim()
      : '';
  if (!isSentField(field)) {
    const isThere =
      standsAt !== undefined && text === formatGrind(standsAt, scale);
    return {
      value: isThere ? standsAt : parseGrind(text, scale),
      isEmpty: text === '',
    };
  }
  const number = text === '' ? 0 : Number(text.replace(',', '.'));
  return {
    value:
      Number.isFinite(number) && number > 0 ? Math.round(number) : undefined,
    // A brew without a speed or a feed has 0.
    isEmpty: number === 0,
  };
}

/** What a grinder told, in the steps of the form. A speed or a feed of 0 is none. */
export function toldValues(
  { grind, speed, feed }: GrinderReading,
  scale: IGrindScale,
): SyncInput['reading'] {
  const set = (value: number | undefined): number | undefined =>
    value !== undefined && value > 0 ? Math.round(value) : undefined;
  return {
    grind_size: grind === undefined ? undefined : onScale(grind, scale),
    mill_speed: set(speed),
    mill_feed: set(feed),
  };
}

/** The nearest step; a setting beyond the ends of the scale stays what it is. */
function onScale(grind: number, scale: IGrindScale): number {
  const nearest = clampGrind(grind, scale);
  return Math.abs(nearest - grind) < (scale.step ?? 1) ? nearest : grind;
}

/** A brew opens, its grinder connects, or it is before its start again. */
export function begun(input: SyncInput): SyncStep {
  return goOn({}, input);
}

/**
 * What can be done by now: fills what is empty and sends what is wanted. The speed goes
 * first, as the highest feed follows it. Nothing is sent twice by itself.
 */
export function goOn(state: SyncState, input: SyncInput): SyncStep {
  const next: Partial<Record<SyncField, FieldState>> = {};
  const put: Partial<Record<SyncField, number>> = {};
  const send: Partial<Record<SentField, number>> = {};
  for (const field of SYNC_FIELDS) {
    const shown = input.fields[field];
    if (!shown) {
      continue;
    }
    const before = state[field];
    const one = before
      ? pulledDown(field, before, input)
      : opened(field, shown, input);
    next[field] = one;
    const filling = isFeedToWait(field, next.mill_speed, input)
      ? undefined
      : fillingOf(field, shown, one, input);
    if (filling !== undefined) {
      put[field] = filling;
      next[field] = met(filling);
    } else if (isSentField(field) && isToBeSent(field, one, shown, input)) {
      if (one.sent === undefined && one.value === input.reading[field]) {
        next[field] = met(one.value);
      } else if (field === 'mill_speed' || !isPending(next.mill_speed)) {
        send[field] = one.value;
        next[field] = { ...one, stand: 'sending', sent: one.value };
      }
    }
  }
  return {
    state: next,
    ...(Object.keys(put).length > 0 && { put }),
    ...(Object.keys(send).length > 0 && { send }),
  };
}

/** The user, or a choice of his, has given `field` another value or none; also "Retry". */
export function entered(
  state: SyncState,
  field: SyncField,
  input: SyncInput,
): SyncStep {
  const shown = input.fields[field];
  const one = state[field];
  if (!shown || !one) {
    return goOn(state, input);
  }
  const { value } = shown;
  if (isPending(one) && value === one.sent) {
    return goOn(state, input);
  }
  // What is on its way still arrives, so the value from before has to be sent as well.
  const sent = one.stand === 'refused' ? undefined : one.sent;
  const stand =
    sent !== undefined && value !== undefined
      ? 'wanted'
      : standOf(value, one.at);
  return goOn({ ...state, [field]: { at: one.at, value, stand, sent } }, input);
}

/** The grinder tells another value for `field`, which is at rest or the one just sent. */
export function turned(
  state: SyncState,
  field: SyncField,
  input: SyncInput,
): SyncStep {
  const at = input.reading[field];
  const one = state[field] && pulledDown(field, state[field], input);
  const shown = input.fields[field];
  if (at === undefined || !one || !shown) {
    return goOn(state, input);
  }
  if (isPending(one)) {
    const isTaken = one.stand === 'sent' && at === one.sent;
    return goOn(
      { ...state, [field]: isTaken ? met(at) : { ...one, at } },
      input,
    );
  }
  if (at === one.at) {
    return goOn({ ...state, [field]: one }, input);
  }
  if (at === one.value) {
    const isReached =
      field === 'grind_size' && one.stand === 'wanted' && one.at !== undefined;
    return {
      ...goOn({ ...state, [field]: met(at) }, input),
      ...(isReached && { reached: true }),
    };
  }
  if (at === one.sent) {
    // Sent before the form was changed again.
    return goOn({ ...state, [field]: { ...one, at, sent: undefined } }, input);
  }
  if (!comesIntoForm(field, one, shown, input)) {
    const stand = standOf(one.value, at);
    return goOn({ ...state, [field]: { ...one, at, stand } }, input);
  }
  return withPut(goOn({ ...state, [field]: met(at) }, filled(input, field)), {
    [field]: at,
  });
}

/** Writing what was `sent` has ended. That it is `ok` says nothing about the grinder. */
export function answered(
  state: SyncState,
  sent: SyncStep['send'],
  ok: boolean,
  input: SyncInput,
): SyncStep {
  const next: Partial<Record<SyncField, FieldState>> = { ...state };
  for (const field of ['mill_speed', 'mill_feed'] as const) {
    const one = state[field];
    if (one?.stand !== 'sending' || one.sent !== sent?.[field]) {
      continue;
    }
    if (!ok) {
      next[field] = missed(field, one, input);
    } else {
      next[field] =
        input.reading[field] === one.sent
          ? met(one.sent)
          : { ...one, stand: 'sent' };
    }
  }
  return goOn(next, input);
}

/** The time in which the grinder should have told what was sent is over. */
export function overdue(
  state: SyncState,
  field: SentField,
  input: SyncInput,
): SyncStep {
  const one = state[field];
  return goOn(
    one && isPending(one)
      ? { ...state, [field]: missed(field, one, input) }
      : state,
    input,
  );
}

/** The grinder was set to N: what still differs goes there once. */
export function ready(state: SyncState, input: SyncInput): SyncStep {
  const next: Partial<Record<SyncField, FieldState>> = { ...state };
  for (const field of ['mill_speed', 'mill_feed'] as const) {
    const one = state[field];
    const at = input.reading[field];
    if (one && at !== undefined) {
      next[field] = { at, value: one.value, stand: standOf(one.value, at) };
    }
  }
  return goOn(next, input);
}

/** The user takes the grind size at which the grinder stands. */
export function taken(state: SyncState, input: SyncInput): SyncStep {
  const at = state.grind_size?.at;
  return at === undefined
    ? goOn(state, input)
    : withPut(
        goOn({ ...state, grind_size: met(at) }, filled(input, 'grind_size')),
        { grind_size: at },
      );
}

function opened(
  field: SyncField,
  { value }: SyncValue,
  { reading, isTurning }: SyncInput,
): FieldState {
  const at = field === 'grind_size' && isTurning ? undefined : reading[field];
  return { at, value, stand: standOf(value, at) };
}

function met(value: number): FieldState {
  return { at: value, value, stand: 'same' };
}

function standOf(
  value: number | undefined,
  at: number | undefined,
): FieldState['stand'] {
  if (value === undefined) {
    return 'none';
  }
  return value === at ? 'same' : 'wanted';
}

/**
 * A lower speed takes the feed down with it, which nobody has set. That shows only while
 * the highest feed is the lower one, so it counts at once and not when the feed is at rest.
 */
function pulledDown(
  field: SyncField,
  one: FieldState,
  { reading, limits }: SyncInput,
): FieldState {
  const at = reading[field];
  const highest = field === 'mill_feed' ? limits.mill_feed?.max : undefined;
  if (
    at !== highest ||
    !(one.at > highest) ||
    isPending(one) ||
    at === one.sent
  ) {
    return one;
  }
  const isRefused = one.stand === 'refused' && one.value !== at;
  return { ...one, at, stand: isRefused ? 'refused' : standOf(one.value, at) };
}

/** What the grinder tells of its feed is not the last word before the speed is there. */
function isFeedToWait(
  field: SyncField,
  speed: FieldState | undefined,
  { fields }: SyncInput,
): boolean {
  return (
    field === 'mill_feed' &&
    (isPending(speed) || fields.mill_speed?.isHeld === true)
  );
}

function isPending(one: FieldState | undefined): boolean {
  return one?.stand === 'sending' || one?.stand === 'sent';
}

function isWithin(
  value: number | undefined,
  limit: GrinderLimit | undefined,
): boolean {
  return (
    value !== undefined &&
    limit !== undefined &&
    value >= limit.min &&
    value <= limit.max
  );
}

function isToBeSent(
  field: SentField,
  one: FieldState,
  { isHeld }: SyncValue,
  { takesValues, limits }: SyncInput,
): boolean {
  return (
    one.stand === 'wanted' &&
    !isHeld &&
    takesValues !== false &&
    isWithin(one.value, limits[field])
  );
}

/** What comes from the grinder into a field that nobody has filled or emptied. */
function fillingOf(
  field: SyncField,
  { isEmpty, isCleared, isHeld }: SyncValue,
  { at }: FieldState,
  { reading, takesValues }: SyncInput,
): number | undefined {
  if (!isEmpty || isCleared || isHeld) {
    return undefined;
  }
  if (!isSentField(field)) {
    return at;
  }
  // A preset has values of its own.
  return takesValues === false ? undefined : reading[field];
}

/** Whether what the user has set at the grinder replaces what the form has. */
function comesIntoForm(
  field: SyncField,
  one: FieldState,
  { isEmpty, isHeld }: SyncValue,
  { limits, takesValues }: SyncInput,
): boolean {
  if (isHeld || one.at === undefined) {
    return false;
  }
  if (!isSentField(field)) {
    return one.stand === 'same' || isEmpty;
  }
  if (takesValues === false) {
    return false;
  }
  switch (one.stand) {
    case 'none':
      return isEmpty;
    case 'wanted':
      return !isWithin(one.value, limits[field]);
    default:
      return true;
  }
}

/** It was sent in vain. What the grinder cannot take now is no failure. */
function missed(
  field: SentField,
  { value }: FieldState,
  { reading, limits, takesValues }: SyncInput,
): FieldState {
  const at = reading[field];
  if (value === at) {
    return met(at);
  }
  const isRefused = takesValues !== false && isWithin(value, limits[field]);
  return { at, value, stand: isRefused ? 'refused' : 'wanted' };
}

/** The form does not have yet what is put into it with this step. */
function filled(input: SyncInput, field: SyncField): SyncInput {
  const shown = input.fields[field];
  return shown
    ? {
        ...input,
        fields: { ...input.fields, [field]: { ...shown, isEmpty: false } },
      }
    : input;
}

function withPut(step: SyncStep, put: SyncStep['put']): SyncStep {
  return { ...step, put: { ...step.put, ...put } };
}

export interface SyncLine {
  readonly kind:
    | 'not-set-up'
    | 'away'
    | 'searching'
    | 'not-found'
    | 'bluetooth-off'
    | 'permission'
    | 'connected'
    | 'stands-at';
  /** Where the grinder stands. */
  readonly at?: number;
  /** Left out once the grinder stands there, or without a target. */
  readonly target?: number;
}

export type SyncNote =
  | { readonly kind: 'sending' | 'set' | 'not-taken' }
  | { readonly kind: 'out-of-range'; readonly limit: GrinderLimit };

/** What a brew before its start says of its grinder, without words. */
export interface SyncView {
  /** The one line at the grind size. */
  readonly line: SyncLine;
  /** Said once for speed and feed: a preset is chosen on the grinder. */
  readonly waitsForNeutral: boolean;
  /** What speed and feed say of their values. */
  readonly notes: Readonly<Partial<Record<SentField, SyncNote>>>;
}

/** While the grinder is not connected; undefined for a mill that cannot be connected. */
export function awayView(
  mill: Pick<Mill, 'model'>,
  standing: Exclude<GrinderStanding, 'connected'>,
): SyncView | undefined {
  if (standing === 'never' && !hasGrinderModel(mill)) {
    return undefined;
  }
  return { line: { kind: LINES[standing] }, waitsForNeutral: false, notes: {} };
}

const LINES: Readonly<
  Record<Exclude<GrinderStanding, 'connected'>, SyncLine['kind']>
> = {
  never: 'not-set-up',
  away: 'away',
  searching: 'searching',
  unreachable: 'not-found',
  'bluetooth-off': 'bluetooth-off',
  permission: 'permission',
};

/** While the grinder is connected. */
export function syncView(state: SyncState, input: SyncInput): SyncView {
  const { at, value, stand } = state.grind_size ?? {};
  const notes: Partial<Record<SentField, SyncNote>> = {};
  let waitsForNeutral = false;
  for (const field of ['mill_speed', 'mill_feed'] as const) {
    const note = noteOf(field, state[field], input);
    if (note === 'waits-for-neutral') {
      waitsForNeutral = true;
    } else if (note) {
      notes[field] = note;
    }
  }
  return {
    line:
      at === undefined
        ? { kind: 'connected' }
        : {
            kind: 'stands-at',
            at,
            ...(stand === 'wanted' && { target: value }),
          },
    waitsForNeutral,
    notes,
  };
}

function noteOf(
  field: SentField,
  one: FieldState | undefined,
  { fields, limits, reading, takesValues }: SyncInput,
): SyncNote | 'waits-for-neutral' | undefined {
  const shown = fields[field];
  const limit = limits[field];
  // What is being changed says nothing until it counts.
  if (one?.value === undefined || one.value !== shown?.value) {
    return undefined;
  }
  if (limit && !isWithin(one.value, limit)) {
    return { kind: 'out-of-range', limit };
  }
  if (one.stand === 'same' && one.value === reading[field]) {
    return { kind: 'set' };
  }
  if (takesValues === false) {
    return 'waits-for-neutral';
  }
  if (one.stand === 'refused') {
    return { kind: 'not-taken' };
  }
  const isUnderWay =
    isPending(one) || (one.stand === 'wanted' && !shown.isHeld);
  return limit && isUnderWay ? { kind: 'sending' } : undefined;
}
