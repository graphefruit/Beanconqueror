import type { Measured } from '../../brew-session/brew-session';
import type { ClockTime } from '../../brew-session/rules/timer-status';
import type { BrewFlow } from '../../classes/brew/brewFlow';
import { REFERENCE_GRAPH_TYPE } from '../../enums/brews/referenceGraphType';
import type { IBrew } from '../../interfaces/brew/iBrew';
import { storedSeconds } from '../core/local-day';
import { jsonCopy } from '../core/read-only';
import { optionKey, ReferenceKind } from '../graphs/reference-choice-rules';
import { reconcileFormBeans } from './brew-bean-form-rules';
import {
  ChoiceSources,
  fieldsWith,
  firstChoice,
  KeptSources,
  leftOut,
  millNow,
  openOne,
  storedOne,
  withBean,
  withOpenChoice,
} from './brew-choice-rules';
import { BrewDraft, DraftValues, EMPTY_VALUES } from './brew-draft';
import {
  brewToStartFrom,
  draftFrom,
  DraftStart,
  lastBrewWith,
  takenFields,
  takesPreparation,
  valuesOfBrew,
} from './brew-draft-rules';
import type {
  BrewEntry,
  ChosenReference,
  LeftOut,
  UndoStep,
} from './brew-entry';
import { asOpened, storedLayers, withoutChange } from './brew-entry-rules';
import { BesideChoice, withChoice } from './brew-entry-undo-rules';
import { beanAsGroup } from './brew-prefill-index';
import { machineOf } from './machine-choice-rules';
import { newestWith, type BrewRule } from './prefill-rules';
import { remindersOf, type BrewReminders } from './reminder-rules';

/**
 * What a brew begins with, as pure functions: what stands in its form by the way in which
 * somebody came there. Nothing of it shows as changed or as entered, so a form that is closed
 * untouched has nothing to lose.
 */

/** What a form begins with. */
export interface OpenedEntry {
  readonly entry: BrewEntry;
  /** The same as it was then, for `isBegun()`. */
  readonly opened: BrewEntry;
  /**
   * The earlier brew that it starts from. Its machine goes on from there, too, as long as no
   * other method is chosen.
   */
  readonly from?: object;
  /** A bean that was brought from the archive, as by its tag; it stays as the brew is kept. */
  readonly fromArchive?: string;
  /** The results of a stored brew, for `load()` of the brew session. */
  readonly measured?: Measured;
  /** Typed before the brew was put aside, for `enterTime()` of the session. */
  readonly time?: ClockTime;
  /** What "Undo" takes back, such as a shot that was thrown away. */
  readonly undo?: UndoStep;
}

/** A brew that was put aside, for the next "+". */
export interface KeptEntry extends Omit<OpenedEntry, 'measured'> {
  /** When that was, in unix seconds. */
  readonly at: number;
}

/** How somebody comes to the form of a brew, and what they bring. */
export type BrewWay =
  /** "+", with a brew that was put aside. */
  | { readonly by: 'kept'; readonly kept: KeptEntry }
  /** "+" without one, or a shared shot, whose curve the brew is drawn against. */
  | { readonly by: 'new'; readonly curve?: BrewFlow }
  /** "Brew" at a method; a tag of a bean can ask for the method first. */
  | { readonly by: 'method'; readonly method: string; readonly bean?: string }
  | { readonly by: 'bean'; readonly bean: string }
  | { readonly by: 'repeat'; readonly brew: object }
  | { readonly by: 'edit'; readonly brew: IBrew };

type NewWay = Exclude<BrewWay, { readonly by: 'kept' | 'edit' }>;

export interface OpenSources extends ChoiceSources {
  /** The id of a new brew. */
  readonly uuid: string;
  /** What goes along at the machine as an entry gets this draft, with another bean or method. */
  readonly atMachine: (entry: BrewEntry, draft: BrewDraft) => BesideChoice;
  /** A curve or a brew that can be chosen as reference, by its `optionKey()`. */
  readonly curveOf: (key: string) => ChosenReference | undefined;
}

export function openEntry(way: BrewWay, sources: OpenSources): OpenedEntry {
  switch (way.by) {
    case 'kept':
      return openKept(way.kept, sources);
    case 'edit':
      return openStored(way.brew, sources);
    default:
      return openNew(way, sources);
  }
}

function openNew(way: NewWay, sources: OpenSources): OpenedEntry {
  const { uuid } = sources;
  const kind = way.by === 'repeat' ? 'repeat' : 'new';
  const first = firstChoice(sources);
  const values: DraftValues = {
    ...EMPTY_VALUES,
    ...first,
    ...millNow(first.mill, sources),
    ...(way.by === 'method' && { method_of_preparation: way.method }),
  };
  const from = earlierBrew(way, values, sources);
  const taken: BrewDraft = from
    ? draftFrom(from.brew, draftStart(kind, from.rule, values, sources))
    : { entry: kind, values, origins: {} };
  const missing = from ? missingOf(from.brew, taken, sources) : [];
  const bean = 'bean' in way ? way.bean : undefined;
  const draft = bean ? withBean(taken, bean, sources) : taken;
  const reminders = from && earlierReminders(from, draft, sources);
  const entry: BrewEntry = {
    uuid,
    draft,
    corrected: {},
    oneOfTwoCups: false,
    photos: { config: { uuid }, attachments: [] },
    ...(way.by === 'new' &&
      way.curve && { reference: { kind: 'imported', flow: way.curve } }),
    ...(reminders && { reminders }),
    leftOut: bean ? missing.filter(({ of }) => of !== 'bean_type') : missing,
  };
  return {
    entry,
    opened: asOpened(entry),
    ...(from && { from: from.brew }),
    ...(bean && !openOne(sources.beans, bean) && { fromArchive: bean }),
  };
}

/** Those of the brew that is repeated, else the last that somebody has set for such a brew. */
function earlierReminders(
  from: { readonly brew: object },
  { entry, values }: BrewDraft,
  { index }: OpenSources,
): BrewReminders | undefined {
  const newest =
    entry === 'repeat'
      ? from
      : newestWith(index().withReminders, {
          group: beanAsGroup({ bean: values.bean }),
          preparation: values.method_of_preparation,
        });
  return newest && remindersOf(newest.brew);
}

/** The brew that a new one takes its values from. */
function earlierBrew(
  way: NewWay,
  { method_of_preparation: chosen }: DraftValues,
  { index, settings, methods }: OpenSources,
): { readonly brew: object; readonly rule?: BrewRule } | undefined {
  const method = storedOne(methods, chosen);
  if (!method) {
    return undefined;
  }
  switch (way.by) {
    case 'repeat':
      return { brew: way.brew };
    case 'method':
      return lastBrewWith(index, method, settings);
    default:
      return brewToStartFrom(index, chosen, settings, methods);
  }
}

function draftStart(
  entry: 'new' | 'repeat',
  rule: BrewRule | undefined,
  values: DraftValues,
  sources: OpenSources,
): DraftStart {
  const { settings, beans, methods, mills, index, vesselOf } = sources;
  return {
    entry,
    rule,
    values,
    preparation: storedOne(methods, values.method_of_preparation),
    settings,
    milliseconds: settings.brew_milliseconds,
    index,
    openBean: (uuid) => openOne(beans, uuid) !== undefined,
    openPreparation: (uuid) => openOne(methods, uuid),
    openMill: (uuid) => openOne(mills, uuid),
    vesselOf,
    shows: (field, brew) => fieldsWith(brew, sources).includes(field),
  };
}

/** What was to come along from the earlier brew and is gone. */
function missingOf(
  brew: object,
  { entry, values }: BrewDraft,
  sources: OpenSources,
): LeftOut[] {
  const { settings, methods } = sources;
  const kind = entry === 'repeat' ? entry : 'new';
  const method = storedOne(methods, values.method_of_preparation);
  const takes = takenFields(kind, method, settings);
  const earlier = valuesOfBrew(brew);
  return leftOut(
    // A stored brew that names no burrs has those that its grinder came with.
    { ...earlier, mill_burr: earlier.mill_burr || earlier.mill },
    values,
    sources,
  ).filter(({ of }) =>
    of === 'method_of_preparation'
      ? takesPreparation(kind, settings)
      : takes(of),
  );
}

function openKept(
  { entry: kept, opened, from, fromArchive, time, undo }: KeptEntry,
  given: OpenSources,
): OpenedEntry {
  const sources = { ...given, fromArchive };
  const entry = withoutGone(kept, sources);
  const hasMethod =
    entry.draft.values.method_of_preparation ===
    kept.draft.values.method_of_preparation;
  return {
    entry,
    opened,
    ...(from && hasMethod && { from }),
    ...(fromArchive && { fromArchive }),
    ...(time && showsTime(entry, sources) && { time }),
    ...(undo && { undo: undoWithoutGone(undo, sources) }),
  };
}

const NO_TIME: ClockTime = { seconds: 0, milliseconds: 0 };

/** Or the undo would take what gave way for something entered, and bring what is gone. */
function undoWithoutGone(
  undo: UndoStep,
  sources: OpenSources & KeptSources,
): UndoStep {
  const before = withoutGone(undo.before, sources);
  return {
    ...undo,
    before,
    after: withoutGone(undo.after, sources),
    ...(undo.time && !showsTime(before, sources) && { time: NO_TIME }),
  };
}

/**
 * A typed time lies in the clock of the session, so it does not go with its field by itself:
 * the brew would begin from a time that nobody sees.
 */
function showsTime({ draft }: BrewEntry, sources: ChoiceSources): boolean {
  return fieldsWith(draft.values, sources).includes('brew_time');
}

/** Bean, method and grinder that are gone by now give way, but not in a brew that has started. */
function withoutGone(
  entry: BrewEntry,
  sources: OpenSources & KeptSources,
): BrewEntry {
  const { draft } = entry;
  if (draft.brewed) {
    return entry;
  }
  const next = withOpenChoice(draft, sources);
  if (next === draft) {
    const same = canGoBack(draft, sources) ? entry : withoutChange(entry);
    return { ...same, leftOut: [] };
  }
  return {
    ...withChoice(entry, next, sources.atMachine(entry, next)),
    leftOut: leftOut(draft.values, next.values, sources),
  };
}

/** Whether nothing that is gone comes back with the undo of the last choices. */
function canGoBack({ change }: BrewDraft, sources: KeptSources): boolean {
  return (
    !change ||
    (withOpenChoice(change.before, sources) === change.before &&
      canGoBack(change.before, sources))
  );
}

function openStored(brew: IBrew, sources: OpenSources): OpenedEntry {
  const stored = jsonCopy(brew);
  const { values, corrected, measured } = storedLayers(stored);
  reconcileFormBeans(values);
  const { uuid, unix_timestamp } = stored.config;
  const at = storedSeconds(unix_timestamp);
  const machine = machineOf(stored);
  const reference = storedReference(stored, sources);
  const entry: BrewEntry = {
    uuid,
    draft: { entry: 'edit', values, origins: {} },
    corrected,
    ...(machine && { machine, stopFrom: 'form' }),
    oneOfTwoCups: false,
    ...(at && { at }),
    photos: { config: { uuid }, attachments: [...(stored.attachments ?? [])] },
    ...(reference && { reference }),
    leftOut: [],
    stored,
  };
  return { entry, opened: asOpened(entry), measured };
}

const REFERENCES: Readonly<
  Partial<Record<REFERENCE_GRAPH_TYPE, ReferenceKind>>
> = {
  [REFERENCE_GRAPH_TYPE.BREW]: 'brew',
  [REFERENCE_GRAPH_TYPE.GRAPH]: 'graph',
};

/** One that is gone stays with its brew, which is stored with it again. */
function storedReference(
  { reference_flow_profile: reference }: IBrew,
  { curveOf }: OpenSources,
): ChosenReference | undefined {
  if (reference?.type === REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH) {
    return { kind: 'imported' };
  }
  const kind = REFERENCES[reference?.type];
  if (!kind) {
    return undefined;
  }
  const { uuid } = reference;
  const unknown = { kind, uuid, name: '', at: 0, seconds: 0, grams: 0 };
  return curveOf(optionKey(kind, uuid)) ?? unknown;
}
