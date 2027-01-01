import type {
  MachineParams,
  MachineTold,
} from '../../../app/brew/machines/machine-face';
import { MACHINE_FACES } from '../../../app/brew/machines/machine-faces';
import { withSanremoMode } from '../../../app/brew/machines/sanremo/sanremo-face';
import type { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import type { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import type { ISanremoYOUParams } from '../../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import type { BrewDraft } from '../brew-draft';
import {
  changeBean,
  changeMill,
  changePreparation,
  PreparationSources,
} from '../brew-draft-change-rules';
import type { BrewEntry, UndoStep } from '../brew-entry';
import {
  thrownAway,
  undone,
  undoneChange,
  withChoice,
} from '../brew-entry-undo-rules';
import { prefillIndex } from '../brew-prefill-index';
import {
  isChoiceGone,
  machineChoice,
  machineOf,
  MachineSources,
  machineStop,
  stepWithMachine,
  withMachine,
  withMachineParams,
  withStartStop,
  withStop,
  withStopOn,
} from '../machine-choice-rules';
import { draftWith, entryWith, shotWith } from './played-brew';

/** What a method has connected, and what is set on the page of that machine. */
export interface Connected {
  readonly type: PreparationDeviceType;
  readonly customParams?: Readonly<Record<string, unknown>>;
}

export interface Kitchen {
  /** By their uuids; one without a machine has nothing connected. */
  readonly methods: Readonly<Record<string, Connected | undefined>>;
  readonly brews?: readonly object[];
}

/** How a brew is opened. */
export interface Opening {
  readonly bean?: string;
  /** The brew that a new one starts from. */
  readonly from?: object;
  readonly repeats?: object;
  readonly edits?: object;
}

type Names = MachineTold['names'];
type Stop = [weight: number | undefined, from: BrewEntry['stopFrom']];

function stopOf({ machine, stopFrom }: BrewEntry): Stop {
  return [machineStop(machine, MACHINE_FACES)?.now?.weight, stopFrom];
}

/**
 * The form of a brew as far as its machine goes: it keeps the entry as the state of the form
 * does, and asks the rules at the same moments.
 */
export class MachineForm {
  public entry: BrewEntry;
  /** Said once the machine has answered. */
  public isGone = false;
  private told: MachineTold = { connected: undefined };
  private from: object | undefined;
  /** From the end of the shot until it is thrown away or goes on. */
  private isOver = false;
  /** What "Undo" takes back after "Record anew". */
  private reset: UndoStep | undefined;

  constructor(private readonly kitchen: Kitchen) {}

  public opens(
    method: string,
    { bean = 'kenya', from, repeats, edits }: Opening = {},
  ): this {
    const kind = edits ? 'edit' : repeats ? 'repeat' : 'new';
    const machine = edits && machineOf(edits);
    this.from = repeats ?? from;
    this.entry = entryWith({
      draft: {
        ...draftWith({ bean, method_of_preparation: method }),
        entry: kind,
      },
      ...(machine && { machine, stopFrom: 'form' as const }),
      ...(edits && { stored: edits as IBrew }),
    });
    return edits ? this : this.asks();
  }

  /** The machine of the method is looked for, so nobody has heard of it yet. */
  public asks(): this {
    return this.hears({ connected: undefined });
  }

  public answers(names?: Names): this {
    return this.hears({ connected: true, ...(names && { names }) });
  }

  /** It can have told what it has before it went. */
  public staysAway(names?: Names): this {
    return this.hears({ connected: false, ...(names && { names }) });
  }

  private hears(told: MachineTold): this {
    this.told = told;
    const sources = this.sources();
    this.isGone = isChoiceGone(this.entry, sources);
    this.reset &&= stepWithMachine(this.reset, sources);
    return this.takes(withMachine(this.entry, sources));
  }

  /** "Record anew" of a stored brew, whose machine is only connected now. */
  public recordsAnew(): this {
    this.reset = thrownAway(this.entry, shotWith({}));
    return this.takes(this.reset.after).asks();
  }

  /** "Undo" of that. */
  public hasItsShotBack(): this {
    return this.takes(undone(this.entry, this.reset));
  }

  public choosesMethod(...uuids: string[]): this {
    for (const uuid of uuids) {
      this.told = { connected: undefined };
      this.from = undefined;
      this.chooses(changePreparation(this.entry.draft, uuid, this.found()));
    }
    return this;
  }

  public choosesBean(uuid: string): this {
    return this.chooses(
      changeBean(this.entry.draft, { bean: uuid }, this.found()),
    );
  }

  public choosesGrinder(uuid: string): this {
    return this.chooses(
      changeMill(this.entry.draft, { mill: uuid }, this.found()),
    );
  }

  /** In the sheet of a Sanremo YOU. */
  public choosesMode(mode: SanremoYOUMode): this {
    const params = this.entry.machine.params as ISanremoYOUParams;
    return this.sets(withSanremoMode(params, mode));
  }

  /** In the sheet of any machine. */
  public sets(params: MachineParams[keyof MachineParams]): this {
    return this.takes(withMachineParams(this.entry, params, this.sources()));
  }

  /** On the plate. */
  public types(weight: number): this {
    return this.takes(withStop(this.entry, weight, MACHINE_FACES));
  }

  /** The switch in the sheet of the machine, after it was off. */
  public stopsAgain(): this {
    return this.takes(withStopOn(this.entry, this.sources()));
  }

  public starts(): this {
    const { draft } = this.entry;
    return this.takes({ ...this.entry, draft: { ...draft, brewed: true } });
  }

  /** The shot is over, whoever has ended it. */
  public stops(): this {
    this.isOver = true;
    return this;
  }

  public resumes(): this {
    this.isOver = false;
    return this;
  }

  /** "Reset" of the shot of a new brew. */
  public throwsAway(): this {
    this.isOver = false;
    const { after } = thrownAway(this.entry, shotWith({}));
    return this.takes(withMachine(after, this.sources()));
  }

  public undoes(): this {
    return this.takes(undoneChange(this.entry, () => true));
  }

  public get params(): Readonly<Record<string, unknown>> | undefined {
    return this.entry.machine?.params as Record<string, unknown> | undefined;
  }

  /** What the app would stop the machine at, and where that comes from. */
  public get stop(): Stop {
    return stopOf(this.entry);
  }

  /** The weight to be had in the place of one that was typed; undefined for none. */
  public get offered(): Stop | undefined {
    const offer = withStartStop(this.entry, this.sources());
    return offer === this.entry ? undefined : stopOf(offer);
  }

  public takesOffered(): this {
    return this.takes(withStartStop(this.entry, this.sources()));
  }

  public sources(): MachineSources {
    const { methods, brews = [] } = this.kitchen;
    const { method_of_preparation: uuid } = this.entry.draft.values;
    return {
      method: {
        config: { uuid },
        connectedPreparationDevice: methods[uuid] as Required<Connected>,
      },
      faces: MACHINE_FACES,
      told: this.told,
      isOver: this.isOver,
      ...(this.from && { from: this.from }),
      index: () => prefillIndex(brews),
      brewsOf: (preparation) =>
        (brews as readonly { method_of_preparation?: string }[]).filter(
          (brew) => brew.method_of_preparation === preparation,
        ),
    };
  }

  private chooses(draft: BrewDraft): this {
    const { entry } = this;
    // The machine is that of the method that is chosen now.
    this.entry = { ...entry, draft };
    const sources = this.sources();
    return this.takes(
      withChoice(entry, draft, machineChoice(entry, draft, sources)),
    );
  }

  private takes(entry: BrewEntry): this {
    this.entry = entry;
    return this;
  }

  private found(): PreparationSources {
    const { brews = [] } = this.kitchen;
    return {
      index: () => prefillIndex(brews),
      openMill: (uuid) => ({ config: { uuid, unix_timestamp: 1 }, burrs: [] }),
      shows: () => true,
      fills: () => true,
      milliseconds: true,
    };
  }
}
