import { isUndefined, omitBy } from 'lodash';

import type {
  MachineFaces,
  MachineParams,
  MachineStop,
  MachineTold,
} from '../../app/brew/machines/machine-face';
import { MACHINE_CAPABILITIES } from '../../brew-session/rules/machine-capabilities';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { IPreparationDeviceBrew } from '../../interfaces/brew/iPreparationDeviceBrew';
import type { IConnectedPreparationDevice } from '../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { field, isStoredObject } from '../core/stored-entry-fields';
import {
  brewStopProgram,
  ChosenStop,
  chosenStop,
  newBrewStop,
  StartStop,
  SWITCHED_ON_GRAMS,
} from '../preparations/stop-weight-rules';
import type { BrewDraft, DraftValues } from './brew-draft';
import { takenMachine, valuesOfBrew } from './brew-draft-rules';
import type { BrewEntry, UndoStep } from './brew-entry';
import { hasStoredShot } from './brew-entry-rules';
import type { BesideChoice } from './brew-entry-undo-rules';
import type { PrefillIndex } from './brew-prefill-index';

/**
 * What a brew has chosen at its machine, as pure functions. The settings go with the kind of
 * machine that its method has: a brew takes them over from the one that it starts from, else
 * from the last one there, and sets them aside for a method with another. The weight that the
 * app stops the machine at goes with bean, method and program, as it is set on the page of the
 * machine, until somebody types one. A brew whose shot is over has what it was made with, until
 * it is recorded anew. What is special to a machine comes in with its face.
 */

/** Where the choice at the machine is looked up. */
export interface MachineSources {
  /** The method of the brew, with the machine that it has connected. */
  readonly method: {
    readonly config: { readonly uuid: string };
    readonly connectedPreparationDevice?: Readonly<
      Pick<IConnectedPreparationDevice, 'type' | 'customParams'>
    >;
  };
  readonly faces: MachineFaces;
  /** What that machine has told: nothing yet in the turn in which its method is chosen. */
  readonly told: MachineTold;
  /**
   * The shot is over: what the brew has at its machine is what it was made with, as in a stored
   * brew, until the shot is thrown away or goes on.
   */
  readonly isOver?: boolean;
  /** The brew that this one was opened with, as long as no other method was chosen. */
  readonly from?: object;
  readonly index: () => PrefillIndex;
  /** The stored brews of a preparation. */
  readonly brewsOf: (preparation: string) => readonly unknown[];
}

type Kind = keyof MachineParams;
type StopFrom = BrewEntry['stopFrom'];

/** The settings of one machine, with where the weight in them comes from. */
interface Held {
  readonly machine: IPreparationDeviceBrew;
  readonly stopFrom?: StopFrom;
}

/** What a stored brew has chosen at its machine; undefined for one that was made without. */
export function machineOf(brew: object): IPreparationDeviceBrew | undefined {
  const machine = field(
    brew as Record<string, unknown>,
    'preparationDeviceBrew',
    undefined,
  ) as IPreparationDeviceBrew | undefined;
  return isChosen(machine) ? machine : undefined;
}

function isChosen(machine: IPreparationDeviceBrew | null | undefined): boolean {
  return (
    isStoredObject(machine) &&
    machine.type !== PreparationDeviceType.NONE &&
    isStoredObject(machine.params)
  );
}

/**
 * An entry with what it has at its machine: to be asked as it is opened, and again once the
 * machine has answered. Then the settings of a Xenia come in, whose scripts nobody knows
 * before, and what the machine does not have any more goes. Nobody has entered that, so the
 * entry as it was opened takes it as well. An entry with another method stays as it is, and a
 * brew whose shot is over has what it was made with until it is recorded anew.
 */
export function withMachine(
  entry: BrewEntry,
  sources: MachineSources,
): BrewEntry {
  const { draft, changed } = entry;
  if (draft.values.method_of_preparation !== sources.method.config.uuid) {
    return entry;
  }
  return withoutMissing({
    ...entry,
    ...machineChoice(entry, draft, sources),
    ...(changed && { changed: stepWithMachine(changed, sources) }),
  });
}

/**
 * The same for what an undo goes by, or it would take the answer for something entered since.
 * A shot that comes back with it was made with what stands there.
 */
export function stepWithMachine(
  step: UndoStep,
  sources: MachineSources,
): UndoStep {
  const isOver = sources.isOver || step.shot !== undefined;
  return {
    ...step,
    before: withMachine(step.before, { ...sources, isOver }),
    after: withMachine(step.after, sources),
  };
}

/**
 * What another bean, method, grinder or source means at the machine, for `withChoice()`:
 * `draft` has the choice already, `entry` not yet.
 */
export function machineChoice(
  entry: BrewEntry,
  draft: BrewDraft,
  sources: MachineSources,
): Pick<BesideChoice, 'machine' | 'stopFrom' | 'aside' | 'asideStopFrom'> {
  const held = heldBy(entry);
  const kinds = [kindOf(sources), kindMadeAt(entry, draft)];
  const own = held.find(({ machine }) => kinds.includes(machine.type));
  const [aside] = held.filter((one) => one !== own);
  const now = settingsNow(own, entry, draft, sources);
  return {
    machine: now?.machine,
    stopFrom: now?.stopFrom,
    aside: aside?.machine,
    asideStopFrom: aside?.stopFrom,
  };
}

/**
 * As long as a brew has its shot, nothing follows a choice that is put right, nothing is taken
 * out, and nobody makes up settings for a machine that it was not made at.
 */
function settingsNow(
  own: Held | undefined,
  entry: BrewEntry,
  draft: BrewDraft,
  sources: MachineSources,
): Held | undefined {
  if (hasShot(entry, sources)) {
    return own;
  }
  return own
    ? kept(own, { from: entry.draft, to: draft }, sources)
    : begun(draft, sources);
}

/** Whether what the brew has at its machine is what the shot was made with that it has. */
function hasShot(entry: BrewEntry, { isOver }: MachineSources): boolean {
  return isOver === true || hasStoredShot(entry);
}

/** A stored brew belongs to its method with the machine of then, not with that of today. */
function kindMadeAt(
  entry: BrewEntry,
  { values }: BrewDraft,
): PreparationDeviceType | undefined {
  return isAsMade(entry, values) ? machineOf(entry.stored)?.type : undefined;
}

/** Whether a stored brew still has its shot, and the method that it was made with. */
function isAsMade(
  entry: BrewEntry,
  { method_of_preparation }: Readonly<DraftValues>,
): boolean {
  const { stored } = entry;
  return (
    !!stored &&
    hasStoredShot(entry) &&
    valuesOfBrew(stored).method_of_preparation === method_of_preparation
  );
}

/**
 * What is stored with a brew of its machine. What nobody can read there of a stored one stays
 * as it is, as long as that is the brew which was made.
 */
export function machineToStore(
  entry: BrewEntry,
): IPreparationDeviceBrew | undefined {
  const { machine, stored, draft } = entry;
  const isUnread = isAsMade(entry, draft.values) && !machineOf(stored);
  return machine ?? (isUnread ? stored.preparationDeviceBrew : undefined);
}

/** Undefined for a method without a machine. That of a later version has no face. */
function kindOf({ method }: MachineSources): Kind | undefined {
  return method.connectedPreparationDevice?.type as Kind | undefined;
}

/** What a brew has at the machine of its method and at the one that is set aside. */
function heldBy(entry: BrewEntry): Held[] {
  const { machine, stopFrom, aside, asideStopFrom } = entry;
  return [
    { machine, stopFrom },
    { machine: aside, stopFrom: asideStopFrom },
  ].filter((held) => isChosen(held.machine));
}

/** What the weight goes by besides the program. */
const STOPPED_BY = ['bean', 'method_of_preparation'] as const;

/** Whether a choice means another weight, unless somebody has typed one. */
export function bringsOtherStop(
  before: Readonly<DraftValues>,
  after: Readonly<DraftValues>,
): boolean {
  return STOPPED_BY.some((key) => before[key] !== after[key]);
}

/** Whether a weight is the one that the page of the machine begins a brew with. */
export function isStopOfPage(from: StopFrom): from is StartStop['from'] {
  return from !== undefined && from !== 'own' && from !== 'form';
}

function kept(
  { machine, stopFrom }: Held,
  { from, to }: { readonly from: BrewDraft; readonly to: BrewDraft },
  sources: MachineSources,
): Held {
  const now = stillThere(machine, sources);
  return bringsOtherStop(from.values, to.values) && follows(to, stopFrom)
    ? withStart(now, to, sources)
    : { machine: now, stopFrom };
}

/** That of a later version has no face, so nobody knows what it has. */
function stillThere(
  machine: IPreparationDeviceBrew,
  { faces, told }: MachineSources,
): IPreparationDeviceBrew {
  const params =
    told.connected && faces[machine.type as Kind]?.first(machine.params, told);
  return params ? { ...machine, params } : machine;
}

/** The settings of a brew that has none of this kind of machine yet. */
function begun(draft: BrewDraft, sources: MachineSources): Held | undefined {
  const { faces, told } = sources;
  const type = kindOf(sources);
  const params = faces[type]?.first(taken(type, draft, sources), told);
  if (!params) {
    return undefined;
  }
  const machine: IPreparationDeviceBrew = { type, params };
  return draft.entry === 'edit' || repeats(draft, sources)
    ? { machine, stopFrom: isStopped(machine, faces) ? 'form' : undefined }
    : withStart(machine, draft, sources);
}

/** Whether a brew has its weight from the one that it repeats: no longer with another method. */
function repeats({ entry }: BrewDraft, { from }: MachineSources): boolean {
  return entry === 'repeat' && from !== undefined;
}

/**
 * What a brew takes over at a kind of machine. Nothing is chosen at one whose shots are
 * imported: what a brew stores there is of its own shot.
 */
function taken(
  type: Kind,
  { entry }: BrewDraft,
  { from, index }: MachineSources,
): IPreparationDeviceBrew['params'] {
  if (entry === 'edit' || MACHINE_CAPABILITIES[type].importOnly) {
    return undefined;
  }
  const ofBrew = (brew: object | undefined) => {
    const machine = brew && machineOf(brew);
    return machine?.type === type ? machine : undefined;
  };
  const machine = ofBrew(from) ?? ofBrew(index().byMachine.get(type)?.brew);
  return machine && takenMachine(machine).params;
}

/**
 * Whether the weight goes with another bean, method or program. One that somebody has typed
 * stays, and so does that of a repeated brew. Nothing follows in a stored brew, or once one
 * has started.
 */
function follows(
  { entry, brewed }: BrewDraft,
  stopFrom: StopFrom | undefined,
): boolean {
  return (
    entry !== 'edit' && !brewed && stopFrom !== 'own' && stopFrom !== 'form'
  );
}

/**
 * The settings with the weight that a brew of this bean, method and program begins with, by
 * the page of the machine. Where that has none, as for a place, the one of the last brew stays.
 */
function withStart(
  machine: IPreparationDeviceBrew,
  draft: BrewDraft,
  sources: MachineSources,
): Held {
  const { faces } = sources;
  const start = startOnPage(machine, draft, sources);
  return start
    ? { machine: stoppedAt(machine, start, faces), stopFrom: start.from }
    : { machine, stopFrom: isStopped(machine, faces) ? 'last' : undefined };
}

function startOnPage(
  machine: IPreparationDeviceBrew,
  { values }: BrewDraft,
  { method, brewsOf }: MachineSources,
): StartStop | undefined {
  const { customParams } = method.connectedPreparationDevice;
  const start = newBrewStop(
    {
      bean: values.bean,
      preparation: values.method_of_preparation,
      machine,
      customParams: (customParams ?? {}) as Record<string, unknown>,
    },
    brewsOf,
  );
  return typeof start === 'object' ? start : undefined;
}

/** The weight that the app stops a machine at, whichever that is. */
export function machineStop(
  machine: IPreparationDeviceBrew | undefined,
  faces: MachineFaces,
): MachineStop<unknown> | undefined {
  return faces[machine?.type as Kind]?.stop?.(machine.params);
}

function stoppedAt(
  machine: IPreparationDeviceBrew,
  stop: ChosenStop,
  faces: MachineFaces,
): IPreparationDeviceBrew {
  return { ...machine, params: machineStop(machine, faces).write(stop) };
}

/** The one that has a weight of its own; a Xenia has one, also without a script for the start. */
function programOf({ type, params }: IPreparationDeviceBrew) {
  return brewStopProgram(
    type,
    (params as { selectedMode?: unknown }).selectedMode,
  );
}

function isStopped(
  machine: IPreparationDeviceBrew,
  faces: MachineFaces,
): boolean {
  return (
    programOf(machine) !== undefined ||
    machineStop(machine, faces)?.now !== undefined
  );
}

/**
 * Whether the machine does not have any more what the brew has chosen there, or was to take
 * over. To be asked before withMachine(), which takes it out.
 */
export function isChoiceGone(
  entry: BrewEntry,
  sources: MachineSources,
): boolean {
  const { faces, told } = sources;
  const { draft } = entry;
  const type = kindOf(sources);
  const face = faces[type];
  if (!face || !told.connected || hasShot(entry, sources)) {
    return false;
  }
  const own = heldBy(entry).find(({ machine }) => machine.type === type);
  const chosen: Record<string, unknown> =
    own?.machine.params ?? taken(type, draft, sources) ?? {};
  const left = face.first(chosen as never, told);
  return Object.entries(chosen).some(
    ([key, value]) => !!value && left[key as keyof typeof left] !== value,
  );
}

/**
 * What somebody has chosen in the sheet of the machine. Another program begins with a weight
 * of its own, as another bean does, and a brew that is only recorded has none. A stored brew
 * that was made without a machine has that of its method then.
 */
export function withMachineParams(
  entry: BrewEntry,
  params: MachineParams[Kind],
  sources: MachineSources,
): BrewEntry {
  const nothing = { type: kindOf(sources), params: {} };
  const { machine: before = nothing, stopFrom, draft } = entry;
  const machine: IPreparationDeviceBrew = { ...before, params };
  if (chosenStop(before).weight !== chosenStop(machine).weight) {
    const isTyped = isStopped(machine, sources.faces);
    return withoutMissing({
      ...entry,
      machine,
      stopFrom: isTyped ? 'own' : undefined,
    });
  }
  const isOther = programOf(before) !== programOf(machine);
  return withoutMissing({
    ...entry,
    ...(isOther && follows(draft, stopFrom)
      ? withStart(machine, draft, sources)
      : { machine }),
  });
}

/** The weight that somebody has typed to stop the machine at; 0 g is off. */
export function withStop(
  entry: BrewEntry,
  weight: number,
  faces: MachineFaces,
): BrewEntry {
  const { machine } = entry;
  return machineStop(machine, faces)?.now
    ? {
        ...entry,
        machine: stoppedAt(machine, { weight }, faces),
        stopFrom: 'own',
      }
    : entry;
}

/**
 * The entry with the weight to be had in the place of one that was typed: to be offered, and
 * taken. It is the same entry where nobody knows another weight; "off" is none.
 */
export function withStartStop(
  entry: BrewEntry,
  sources: MachineSources,
): BrewEntry {
  const { machine } = entry;
  const { faces } = sources;
  const { weight = 0, from } = startOf(entry, sources) ?? {};
  return weight > 0 && weight !== machineStop(machine, faces).now.weight
    ? {
        ...entry,
        machine: stoppedAt(machine, { weight }, faces),
        stopFrom: from,
      }
    : entry;
}

/**
 * The entry with a weight to stop at in the place of 0 g: the one that a new brew begins with,
 * and with where that comes from, or that of a double espresso where nobody knows one.
 */
export function withStopOn(
  entry: BrewEntry,
  sources: MachineSources,
): BrewEntry {
  const { faces } = sources;
  const stopped = withStop(entry, SWITCHED_ON_GRAMS, faces);
  if (stopped === entry) {
    return entry;
  }
  // The default is from nobody, so it gives way to the weight of the next bean or program.
  const { weight = 0, from } = startOf(stopped, sources) ?? {};
  return {
    ...stopped,
    ...(weight > 0 && {
      machine: stoppedAt(stopped.machine, { weight }, faces),
    }),
    stopFrom: weight > 0 ? from : undefined,
  };
}

/**
 * That of the brew that is repeated, else the one on the page of the machine. Where that has
 * none it is the one of the brew that the settings are from, for its own program or place. A
 * stored brew begins with none.
 */
function startOf(
  { machine, stopFrom, draft }: BrewEntry,
  sources: MachineSources,
): { readonly weight: number; readonly from: StopFrom } | undefined {
  const { faces } = sources;
  const isTyped = stopFrom === 'own' && machineStop(machine, faces)?.now;
  if (!isTyped || draft.entry === 'edit') {
    return undefined;
  }
  const params = taken(machine.type as Kind, draft, sources);
  const earlier = params && { ...machine, params };
  const weight = machineStop(earlier, faces)?.now?.weight;
  if (weight !== undefined && repeats(draft, sources)) {
    return { weight, from: 'form' };
  }
  const isSame =
    weight !== undefined && programOrPlace(earlier) === programOrPlace(machine);
  return (
    startOnPage(machine, draft, sources) ??
    (isSame ? { weight, from: 'last' } : undefined)
  );
}

/** A place of a Sanremo YOU is no program; the app knows it by its number alone. */
function programOrPlace(machine: IPreparationDeviceBrew): unknown {
  return programOf(machine) ?? (machine.params as { slot?: unknown }).slot;
}

function withoutMissing(entry: BrewEntry): BrewEntry {
  return omitBy(entry, isUndefined) as unknown as BrewEntry;
}
