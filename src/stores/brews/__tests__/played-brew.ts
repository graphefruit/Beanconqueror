import type { Measured, Shot } from '../../../brew-session/brew-session';
import type { ClockTime } from '../../../brew-session/rules/timer-status';
import { BrewFlow } from '../../../classes/brew/brewFlow';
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
import { BrewEntry, UndoStep } from '../brew-entry';
import {
  enter,
  isBegun,
  resumed,
  ShotNow,
  ShownFrom,
  shownValues,
  started,
} from '../brew-entry-rules';
import { thrownAway, undone } from '../brew-entry-undo-rules';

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

  constructor(public entry: BrewEntry = entryWith()) {}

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

  /** "Reset", or "Record anew" of a stored brew. */
  public resets(imported?: UndoStep): this {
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

  /** What would be saved now. */
  public get stored(): Readonly<DraftValues> {
    return shownValues(this.entry, this.measured).values;
  }
}
