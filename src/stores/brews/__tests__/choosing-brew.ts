import moment from 'moment';

import { MACHINE_FACES } from '../../../app/brew/machines/machine-faces';
import german from '../../../assets/i18n/de.json';
import type { Measured } from '../../../brew-session/brew-session';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { fileTranslator } from '../../../test-utils/translator';
import { DRAFT_FIELDS, DraftField, FieldContent } from '../brew-draft';
import type { BrewEntry, UndoStep } from '../brew-entry';
import type {
  AskedSources,
  HeldEntry,
  HeldSources,
  NextHeld,
} from '../brew-entry-held';
import { changeFacts } from '../brew-entry-held-change-rules';
import {
  addedBean,
  chosenBean,
  chosenMethod,
  chosenMill,
  chosenSource,
  removedBean,
  withoutChoice,
} from '../brew-entry-held-choice-rules';
import {
  afterEvent,
  opened,
  withAnswer,
  withShotTaken,
} from '../brew-entry-held-rules';
import {
  entered,
  typed,
  withParams,
  withStartStopTaken,
  withSuggestion,
  withTarget,
} from '../brew-entry-held-value-rules';
import type { BrewWay } from '../brew-entry-open-rules';
import { brewOf, type BrewToStore } from '../brew-entry-save-rules';
import type { EquipmentSources } from '../brew-equipment-rules';
import { stopAt } from '../brew-target-rules';
import {
  momentWith,
  seenChange,
  type BrewMoment,
  type ChangedOf,
  type ChangeFacts,
  type SeenChange,
} from '../changed-value-rules';
import type { TypedField } from '../field-text-rules';
import { fieldView } from '../field-view-rules';
import type { ShotImport } from '../shot-import-rules';
import { DONE, factsOf } from './field-facts';
import { kitchen, Kitchen, NEW, sourcesOf } from './kitchen-to-brew-in';
import { shotWith } from './played-brew';

export type ChoosingSources = AskedSources & {
  readonly equipment: EquipmentSources;
};

/** German, and at noon of the 24th of December. */
export const DAY_WORDS: EquipmentSources['words'] = {
  t: fileTranslator(german),
  language: 'de',
  formats: { date: 'DD.MM.', withYear: 'DD.MM.YYYY' },
  now: moment('2026-12-24T12:00:00'),
};

/** In unix seconds: `secondsAt('2026-12-24T07:42')`. */
export function secondsAt(time: string): number {
  return moment(time).unix();
}

/** All that the rules ask of a kitchen; nobody has heard of a machine there. */
export function choosingSources(
  stored: Kitchen,
  given: Partial<ChoosingSources> = {},
): ChoosingSources {
  const { curveOf, ...choice } = sourcesOf(stored);
  return {
    choice,
    curveOf,
    faces: MACHINE_FACES,
    told: { connected: undefined },
    brewsOf: (method) =>
      stored.brews.filter((brew) => brew.method_of_preparation === method),
    webhook: undefined,
    writing: { language: 'de', msDigits: 0, grindAsNumber: false },
    equipment: {
      methods: stored.methods,
      mills: stored.mills,
      waters: [],
      vessels: [],
      words: DAY_WORDS,
    },
    ...given,
  };
}

const NO_TIME = { seconds: 0, milliseconds: 0 };

/**
 * A brew in its form in which somebody chooses, by the rules alone: what the form shows of it, and
 * what the last choice has changed there.
 */
export class ChoosingBrew {
  private readonly sources: ChoosingSources;
  private measured: Measured = { time: NO_TIME };
  private isDone = false;
  private held: HeldEntry;

  constructor(
    way: BrewWay = NEW,
    stored: Kitchen = kitchen(),
    given: Partial<ChoosingSources> = {},
  ) {
    this.sources = choosingSources(stored, given);
    this.becomes(opened(way, 'new brew', this.sources));
  }

  public get entry(): BrewEntry {
    return this.held.entry;
  }

  public bean(uuid: string, at = 0): this {
    return this.becomes(chosenBean(this.held, uuid, at, this.asked()));
  }

  public adds(bean: string): this {
    return this.becomes(addedBean(this.held, bean, this.asked()));
  }

  public takesOut(at: number): this {
    return this.becomes(removedBean(this.held, at, this.asked()));
  }

  public method(uuid: string): this {
    return this.becomes(chosenMethod(this.held, uuid, this.asked()));
  }

  public mill(mill: string, mill_burr?: string): this {
    const chosen = { mill, mill_burr };
    return this.becomes(chosenMill(this.held, chosen, this.asked()));
  }

  public source(brew: object): this {
    return this.becomes(chosenSource(this.held, brew, this.asked()));
  }

  public undoes(): this {
    return this.becomes(withoutChoice(this.held, this.asked()));
  }

  public types(field: TypedField, text: string, bean?: number): this {
    const input = { field, text, bean };
    return this.becomes(typed(this.held, input, this.asked()));
  }

  /** From the scale, or chosen in a sheet. */
  public gets(
    field: DraftField,
    content: FieldContent,
    by: 'own' | 'measured' = 'measured',
  ): this {
    const input = { field, content, by };
    return this.becomes(entered(this.held, input, this.asked()));
  }

  public stopsAt(text: string): this {
    return this.becomes(withTarget(this.held, text, this.asked()));
  }

  /** In the sheet of the machine, beside what is set there. */
  public setsAtMachine(params: object): this {
    const next = { ...this.entry.machine.params, ...params };
    return this.becomes(withParams(this.held, next as never, this.asked()));
  }

  /** Takes what the last choice offers in the place of an own value. */
  public takes(of: ChangedOf): this {
    return this.becomes(
      of === 'stop'
        ? withStartStopTaken(this.held, this.asked())
        : withSuggestion(this.held, of),
    );
  }

  /** A whole shot, from its start to its end. */
  public brews(measured: Measured): this {
    this.held = afterEvent(
      this.held,
      { kind: 'started', by: 'button' },
      this.measured,
    );
    this.measured = { time: NO_TIME, ...measured };
    this.held = afterEvent(
      this.held,
      { kind: 'stopped', shot: shotWith(measured) },
      this.measured,
    );
    this.isDone = true;
    return this;
  }

  /** The shot of a machine that keeps them, instead of one that is measured. */
  public imports(beverageQuantity: number): this {
    const shot: ShotImport = {
      source: 'GAGGIUINO',
      id: 7,
      timestamp: 0,
      profile: '',
      flow: new BrewFlow(),
      ms: 28_000,
      beverageQuantity,
    };
    return this.becomes(
      withShotTaken(this.held, shot, undefined, this.asked()),
    );
  }

  /** Throws the shot away; gives what the undo of that goes by. */
  public resets(): UndoStep {
    const shot = shotWith(this.measured);
    this.measured = { time: NO_TIME };
    this.held = afterEvent(this.held, { kind: 'reset', shot }, this.measured);
    this.isDone = false;
    return this.held.undos.reset;
  }

  /** Undefined where nothing stops it by weight, and 0 where that is off. */
  public get stop(): number | undefined {
    return stopAt(this.entry, this.sources);
  }

  /** What each field of the form reads as now, the weight that it is stopped at besides. */
  public get reads(): Record<string, string> {
    const { facts, words } = this.moment();
    const fields = DRAFT_FIELDS.filter((field) => facts.fields.includes(field));
    const texts = fields.map((field) => {
      const { text, unit = '' } = fieldView(field, facts, words);
      return [field, text && `${text} ${unit}`.trim()];
    });
    return {
      ...(Object.fromEntries(texts) as Record<string, string>),
      stop: this.stop ? `${this.stop} g`.replace('.', ',') : '',
    };
  }

  /** What saving it now would store. */
  public get stores(): BrewToStore {
    const { facts } = this.moment();
    const shot = this.isDone ? { measured: this.measured } : undefined;
    return brewOf(this.entry, shot, facts.fields);
  }

  public get facts(): ChangeFacts | undefined {
    const { held, measured, sources } = this;
    return changeFacts(held, measured, this.moment(), sources);
  }

  /** What its sheet tells of; undefined where none opens by itself. */
  public get seen(): SeenChange | undefined {
    const seen = this.facts && seenChange(this.facts);
    return seen?.isNews ? seen : undefined;
  }

  /** What its form shows now. */
  public moment(): BrewMoment {
    const facts = factsOf(this.isDone ? { state: DONE } : {});
    const { writing, equipment } = this.sources;
    const words = {
      ...writing,
      t: equipment.words.t,
      grindScale: { kind: 'text' } as const,
    };
    return momentWith(
      this.entry,
      this.measured,
      { facts, words },
      this.sources,
    );
  }

  private asked(): HeldSources {
    const { measured, isDone } = this;
    return {
      ...this.sources,
      now: { phase: isDone ? 'done' : 'before', measured },
      ...(isDone && { shot: shotWith(measured) }),
    };
  }

  private becomes(next: NextHeld | undefined): this {
    if (!next) {
      throw new Error('That cannot be done now');
    }
    const { held, session } = next;
    this.held = withAnswer(held, this.sources);
    if (!session) {
      return this;
    }
    if ('shot' in session) {
      this.measured = { time: NO_TIME, ...session.shot.measured };
      this.isDone = true;
    } else {
      const time = 'time' in session ? session.time : session.typed;
      this.measured = { ...this.measured, time };
    }
    return this;
  }
}
