import { isUndefined, omit, omitBy, pick } from 'lodash';

import type { LoadedShot, Measured } from '../../brew-session/brew-session';
import type { ClockTime } from '../../brew-session/rules/timer-status';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { IPreparationDeviceBrew } from '../../interfaces/brew/iPreparationDeviceBrew';
import { hasBeanParts } from './brew-bean-rules';
import { BrewDraft, DRAFT_FIELDS, DraftField, DraftValues } from './brew-draft';
import { enterValue } from './brew-draft-change-rules';
import { DraftStart, valueKeys } from './brew-draft-rules';
import type { BrewEntry, UndoStep } from './brew-entry';
import { measuredFor, withoutChange, withoutCurve } from './brew-entry-rules';
import { undone } from './brew-entry-undo-rules';
import type { MachineSources } from './machine-choice-rules';
import type { ShotImport } from './shot-import-rules';

/**
 * A shot that a brew takes over from its machine, as pure functions. All that the machine
 * tells of it goes into the brew, also into a field that is not shown, which is emptied as a
 * new brew is saved. What the machine does not know stays as it is.
 */

/** What an import has to know beside the entry. */
export interface ImportSources
  extends Pick<DraftStart, 'milliseconds'>, Pick<MachineSources, 'faces'> {
  /** The bean that the machine names, once the app has it. */
  readonly bean?: string;
  /** Whether the form has a field for it; without one the session measures none either. */
  readonly hasFirstDrip: boolean;
  /** What lies in the brew session: a shot, or only a time typed before the start. */
  readonly inSession: Pick<UndoStep, 'shot' | 'time'>;
  /** The import that this one takes the place of; nothing of it stays, corrected or not. */
  readonly earlier?: UndoStep;
}

const NO_TIME: ClockTime = { seconds: 0, milliseconds: 0 };

export interface TakenShot {
  /** `after` is the entry from now on. Its undo takes back all imports up to this one. */
  readonly step: UndoStep;
  /** For `load()` of the session. */
  readonly loaded: LoadedShot;
}

/** The brew counts as brewed then, so nothing follows a bean that is put right after it. */
export function withImport(
  entry: BrewEntry,
  shot: ShotImport,
  sources: ImportSources,
): TakenShot {
  const { bean, inSession, earlier } = sources;
  const before = earlier ? undone(entry, earlier) : entry;
  const { shot: recorded, time = NO_TIME } = earlier ?? inSession;
  const had = recorded ? { shot: recorded } : { time };
  const measured = toldBy(shot, sources);
  const isMeasured = (field: DraftField) =>
    measuredFor(field, measured) !== undefined;
  const { draft, corrected, machine, stored } = before;
  const after = withoutChange({
    ...before,
    draft: { ...withNotesOf(shot, draft, bean), brewed: true },
    // What was corrected was the result of the shot before.
    corrected: omit(corrected, DRAFT_FIELDS.filter(isMeasured)),
    machine: machineWith(shot, machine, sources),
    ...(shot.timestamp > 0 && { at: shot.timestamp }),
    ...(stored && { stored: withoutCurve(stored) }),
  });
  return {
    step: { before, after, ...had },
    loaded: {
      measured: { ...recorded?.measured, ...measured },
      flow: shot.flow,
    },
  };
}

function toldBy(
  { ms, firstDripMs, beverageQuantity, temperature, profile }: ShotImport,
  { milliseconds, hasFirstDrip }: ImportSources,
): Measured {
  const time = (all: number): ClockTime => ({
    seconds: Math.floor(all / 1000),
    milliseconds: milliseconds ? all % 1000 : 0,
  });
  return omitBy(
    {
      time: time(ms),
      firstDrip:
        hasFirstDrip && firstDripMs !== undefined
          ? time(firstDripMs)
          : undefined,
      beverage: beverageQuantity || undefined,
      temperature,
      profile: profile || undefined,
    },
    isUndefined,
  );
}

/** What somebody has noted at the machine. Several beans stay, each with its own dose. */
function withNotesOf(
  { grindSize, grindWeight, rating, notes }: ShotImport,
  draft: BrewDraft,
  bean: string | undefined,
): BrewDraft {
  const noted: Partial<DraftValues> = omitBy(
    {
      ...(!hasBeanParts(draft.values) && { bean, grind_weight: grindWeight }),
      grind_size: grindSize,
      rating,
      note: notes,
    },
    isUndefined,
  );
  return DRAFT_FIELDS.filter((field) =>
    valueKeys(field).some((key) => key in noted),
  ).reduce(
    (next, field) =>
      enterValue(next, field, pick(noted, valueKeys(field)), 'measured'),
    draft,
  );
}

/**
 * A brew that was made at another machine, or without one, has what a new one begins with at
 * this. A Meticulous keeps the profile that it is to start, as its shots name another.
 */
function machineWith(
  { source, id, timestamp, profile, profileId }: ShotImport,
  machine: IPreparationDeviceBrew | undefined,
  { faces }: ImportSources,
): IPreparationDeviceBrew {
  const type = PreparationDeviceType[source];
  return {
    type,
    params: {
      ...(machine?.type === type
        ? machine.params
        : faces[type].first(undefined, { connected: true })),
      ...(type !== PreparationDeviceType.METICULOUS && {
        chosenProfileName: profile,
        chosenProfileId: profileId,
      }),
      shotId: id,
      shotTimestamp: timestamp,
    },
  };
}
