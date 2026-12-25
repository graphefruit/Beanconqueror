import { MACHINE_FACES } from '../../../app/brew/machines/machine-faces';
import type { Measured, Shot } from '../../../brew-session/brew-session';
import {
  inMilliseconds,
  type ClockTime,
} from '../../../brew-session/rules/timer-status';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { REFERENCE_GRAPH_TYPE } from '../../../enums/brews/referenceGraphType';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import { reconcileFormBeans } from '../brew-bean-form-rules';
import {
  BrewDraft,
  DRAFT_KEYS,
  DraftField,
  DraftValues,
  EMPTY_VALUES,
  FieldContent,
  Origin,
  Origins,
} from '../brew-draft';
import { BrewEntry, Correction, UndoStep } from '../brew-entry';
import { ImportSources, withImport } from '../brew-entry-import-rules';
import {
  enter,
  isBegun,
  resumed,
  ShotNow,
  ShownFrom,
  shownValues,
  started,
  storedLayers,
} from '../brew-entry-rules';
import { thrownAway, undone } from '../brew-entry-undo-rules';
import { machineOf } from '../machine-choice-rules';
import type { ShotImport } from '../shot-import-rules';

/** Taken over from an earlier brew. */
export const TAKEN: Origin = {
  kind: 'prefilled',
  rule: 'last-brew',
  brew: 'yesterday',
  at: 10,
};
export const OWN: Origin = { kind: 'own' };
export const MEASURED: Origin = { kind: 'measured' };

/** A draft of a new brew, empty but for `values`; the fields in `from` have an origin. */
export function draftWith(
  values: Partial<DraftValues> = {},
  from: Origins = {},
): BrewDraft {
  return {
    entry: 'new',
    values: { ...EMPTY_VALUES, ...values },
    origins: from,
  };
}

export function entryWith(fields: Partial<BrewEntry> = {}): BrewEntry {
  const { uuid = 'brew' } = fields;
  return {
    uuid,
    draft: draftWith(),
    corrected: {},
    oneOfTwoCups: false,
    photos: { config: { uuid }, attachments: [] },
    leftOut: [],
    ...fields,
  };
}

/** A result of a shot that somebody has typed over. */
export function correctedTo(content: FieldContent): Correction {
  return { content, by: 'own' };
}

/** A shot that has measured this; its curve plays no part here. */
export function shotWith(measured: Measured): Shot {
  return {
    measured,
    flow: new BrewFlow(),
    averageFlow: 0,
    stoppedBy: 'button',
    machineNotes: [],
  };
}

/** The curve that a stored brew names, of which nothing else is known here. */
function referenceIn(stored: IBrew): BrewEntry['reference'] {
  const { type, uuid } = stored.reference_flow_profile ?? {};
  const unknown = { uuid, name: '', at: 0, seconds: 0, grams: 0 };
  switch (type) {
    case REFERENCE_GRAPH_TYPE.BREW:
      return { kind: 'brew', ...unknown };
    case REFERENCE_GRAPH_TYPE.GRAPH:
      return { kind: 'graph', ...unknown };
    case REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH:
      return { kind: 'imported' };
    default:
      return undefined;
  }
}

const CLOCK_AT_0: ClockTime = { seconds: 0, milliseconds: 0 };

/**
 * A brew from its form to "Save", without a form and without a session: it keeps the
 * entry as a form does, and is told what the session would tell. As in a form the time
 * always is that of the clock, also before the brew has begun.
 */
export class PlayedBrew {
  private phase: ShotNow['phase'] = 'before';
  private measured: Measured = { time: CLOCK_AT_0 };
  private thrownAway: UndoStep | undefined;
  private imported: UndoStep | undefined;

  constructor(public entry: BrewEntry = entryWith()) {}

  /** A stored brew that is opened: what it had measured lies in the session. */
  public static of(entry: BrewEntry, measured: Measured): PlayedBrew {
    const brew = new PlayedBrew(entry);
    brew.measured = { time: CLOCK_AT_0, ...measured };
    brew.phase = 'done';
    return brew;
  }

  /** The same with the entry that its form makes of it; `fields` are what a case says besides. */
  public static again(
    stored: IBrew,
    fields: Partial<BrewEntry> = {},
  ): PlayedBrew {
    const { values, corrected, measured } = storedLayers(stored);
    reconcileFormBeans(values);
    const { uuid, unix_timestamp: at } = stored.config;
    const machine = machineOf(stored);
    const entry = entryWith({
      uuid,
      draft: { entry: 'edit', values, origins: {} },
      corrected,
      ...(machine && { machine, stopFrom: 'form' as const }),
      at,
      photos: {
        config: { uuid },
        attachments: [...(stored.attachments ?? [])],
      },
      reference: referenceIn(stored),
      stored,
      ...fields,
    });
    return PlayedBrew.of(entry, measured);
  }

  public types(field: DraftField, content: FieldContent): this {
    return this.enters(field, content, 'own');
  }

  /** What the scale or another device hands over at a tap. */
  public takes(field: DraftField, content: FieldContent): this {
    return this.enters(field, content, 'measured');
  }

  private enters(
    field: DraftField,
    content: FieldContent,
    by: 'own' | 'measured',
  ): this {
    const { phase, measured } = this;
    const { entry, time } = enter(
      this.entry,
      { field, content, by },
      { phase, measured },
    );
    this.entry = entry;
    return time ? this.measures({ time }) : this;
  }

  /** The clock goes on from a time that was typed before. */
  public starts(): this {
    const time = this.phase === 'before' ? this.measured.time : CLOCK_AT_0;
    this.entry = started(this.entry);
    this.measured = { time };
    this.thrownAway = undefined;
    this.imported = undefined;
    this.phase = 'running';
    return this;
  }

  public measures(measured: Measured): this {
    this.measured = { ...this.measured, ...measured };
    return this;
  }

  public stops(): this {
    this.phase = 'done';
    return this;
  }

  public resumes(): this {
    this.entry = resumed(this.entry, this.measured);
    this.phase = 'running';
    return this;
  }

  /** Takes the shot of a machine over, in the place of one that it has taken over before. */
  public imports(shot: ShotImport, by: Partial<ImportSources> = {}): this {
    const { measured, imported: earlier } = this;
    const isDone = this.phase === 'done';
    const { step, loaded } = withImport(this.entry, shot, {
      faces: MACHINE_FACES,
      milliseconds: true,
      hasFirstDrip: true,
      inSession: isDone
        ? { shot: shotWith(measured) }
        : { time: measured.time },
      ...(isDone && earlier && { earlier }),
      ...by,
    });
    this.imported = step;
    this.entry = step.after;
    this.measured = { time: CLOCK_AT_0, ...loaded.measured };
    this.phase = 'done';
    return this;
  }

  /** "Undo" after an import. */
  public undoesImport(): this {
    const { shot, time } = this.imported;
    this.entry = undone(this.entry, this.imported);
    this.measured = shot?.measured ?? { time };
    this.phase = shot ? 'done' : 'before';
    this.imported = undefined;
    return this;
  }

  /** "Reset", or "Record anew" of a stored brew. */
  public resets(imported = this.imported): this {
    this.thrownAway = thrownAway(this.entry, shotWith(this.measured), imported);
    this.entry = this.thrownAway.after;
    this.measured = { time: CLOCK_AT_0 };
    this.phase = 'before';
    return this;
  }

  /** "Undo" after the reset. */
  public undoes(): this {
    this.entry = undone(this.entry, this.thrownAway);
    this.measured = this.thrownAway.shot.measured;
    this.thrownAway = undefined;
    this.phase = 'done';
    return this;
  }

  /** Whether it is another brew now than the one that was opened. */
  public isBegunSince(opened: BrewEntry): boolean {
    const { measured, thrownAway: undo } = this;
    return isBegun(this.entry, opened, { measured, undo });
  }

  /** What a field shows and where that comes from. */
  public shows(field: DraftField): [unknown, ShownFrom] {
    const { values, from } = shownValues(this.entry, this.measured);
    return [values[DRAFT_KEYS[field][0]], from[field]];
  }

  /** As the session gives it for "Save": none where nothing was measured and no time typed. */
  public get shot(): Shot | undefined {
    const { phase, measured } = this;
    return phase === 'before' && inMilliseconds(measured.time) === 0
      ? undefined
      : shotWith(measured);
  }

  /** What would be saved now. */
  public get stored(): Readonly<DraftValues> {
    return shownValues(this.entry, this.measured).values;
  }
}
