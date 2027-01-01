import { inject, Service, WritableSignal } from '@angular/core';

import type { Suppliers } from '../../brew-session/rules/measure-sources';
import type { Brew } from '../../classes/brew/brew';
import type { BrewFlow } from '../../classes/brew/brewFlow';
import { StorageAddOptions, StorageClass } from '../../classes/storageClass';
import { storedOrReported } from '../../classes/storedOrReported';
import { withinTime } from '../../classes/withinTime';
import { BREW_GRAPH_TYPE } from '../../enums/brews/brewGraphType';
import { REFERENCE_GRAPH_TYPE } from '../../enums/brews/referenceGraphType';
import { UIAlert } from '../../services/uiAlert';
import { UILog } from '../../services/uiLog';
import { SettingsStore } from '../settings/settings.store';
import { writeBeansToSave } from './brew-bean-form-rules';
import { BrewCommands } from './brew-commands';
import {
  afterSaving,
  BrewFollowUps,
  SavedBrew,
  SaveWay,
} from './brew-follow-ups';
import { flowPoints } from './brew-form-rules';
import { managedBrewParameters } from './brew-visibility-rules';
import { FlowFiles } from './flow-files';

/** A machine that is out of reach holds the save of a brew no longer than that. */
export const MACHINE_LOG_LIMIT_MS = 5000;

/** The form still holds the brew: closing the app first, as elsewhere, loses it. */
const FROM_A_FORM = { failedMessage: 'BREW_STORAGE_SAVE_FAILED' };

/** A brew as its form hands it over, which keeps it as it is until it is stored. */
interface BrewToSave {
  readonly brew: Brew;
  readonly flow?: BrewFlow;
  /** What its machine was told in the shot, a line each. */
  readonly machineNotes?: readonly string[];
}

/** A new brew that is to be stored. */
export interface NewBrew extends BrewToSave {
  /** Names its files too: another try with the same one leaves none behind. */
  readonly uuid: string;
  /** Left out, the brew gets the time it is stored at. */
  readonly unixTimestamp?: number;
  /** The shot from Visualizer it was made against, which is stored nowhere yet. */
  readonly reference?: BrewFlow;
  /** Reads the log of the machine, where the user wants it in the note. */
  readonly readMachineLog?: () => Promise<unknown>;
  /** Who has measured it, which its stored graph does not say. */
  readonly suppliers?: Suppliers;
}

/** An edited brew that is to be stored in its place. */
export interface EditedBrew extends BrewToSave, Pick<SavedBrew, 'photos'> {
  /** The file of the graph the brew had when editing began. */
  readonly formerGraph?: string;
}

/** What the runner needs of a form to save its brew. */
export interface BrewFormSave {
  readonly way: Exclude<SaveWay, 'quickRepeat'>;
  /** From the save on, until it failed: the brew is neither saved twice nor given up. */
  readonly saving: WritableSignal<boolean>;
  /** Resolves undefined when the brew was not stored, which the user knows then. */
  readonly store: () => Promise<SavedBrew | undefined>;
  readonly close: () => unknown;
  /**
   * It closes as soon as the brew is stored, so what the user is told and asked then
   * stands over the list behind it.
   */
  readonly closesFirst?: boolean;
}

/**
 * Saves brews and lets follow what has to: a new or an edited one from its
 * form, or the copy of one without a form. A failure before the save keeps the
 * form open and stores nothing; one after it changes nothing about the brew
 * being saved.
 */
@Service()
export class BrewSaveRunner {
  private readonly brewCommands = inject(BrewCommands);
  private readonly followUps = inject(BrewFollowUps);
  private readonly flowFiles = inject(FlowFiles);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  private readonly settings = inject(SettingsStore).settings;

  /**
   * Saves the brew of a form. The form stays open with what was entered until
   * the brew is stored, and then closes whatever follows: at once if it closes
   * first, else after all of that.
   */
  public async saveForm(form: BrewFormSave): Promise<void> {
    if (form.saving()) {
      return;
    }
    this.uiLog.log(`Brew - save (${form.way})`);
    form.saving.set(true);
    let saved: SavedBrew | undefined;
    try {
      saved = await form.store();
    } catch (error) {
      this.uiLog.error('Brew - could not be saved', error);
      // Before the message, which would wait behind the spinner.
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessageWithDetails('BREW_NOT_SAVED', error);
    } finally {
      form.saving.set(saved !== undefined);
    }
    if (!saved) {
      return;
    }
    if (form.closesFirst) {
      const closed = afterSaving(this.uiLog, 'closing its form', () =>
        form.close(),
      );
      await this.followUps.run(saved, form.way, closed);
      return;
    }
    try {
      await this.followUps.run(saved, form.way);
    } finally {
      form.close();
    }
  }

  /**
   * Stores a new brew, once, with its graph and the log of its machine.
   * Resolves undefined when it was not stored, which the user knows then;
   * `toAdd` is as before, for another try.
   */
  public async add(toAdd: NewBrew): Promise<SavedBrew | undefined> {
    const { uuid, unixTimestamp, suppliers } = toAdd;
    const brew = StorageClass.cloneData(toAdd.brew);
    const note = this.noteOf(toAdd);
    brew.note = note;
    brew.config.uuid = uuid;
    const flowProfileLost = !(await this.keepGraphs(brew, toAdd));
    const machineLogLost = !(await this.keepMachineLog(brew, toAdd));
    const stored = await this.storeNew(brew, {
      ...FROM_A_FORM,
      uuid,
      unix_timestamp: unixTimestamp,
    });
    if (!stored) {
      return undefined;
    }
    // The log is for the user alone: what follows gets the note without it.
    stored.note = note;
    return { brew: stored, flowProfileLost, machineLogLost, suppliers };
  }

  /** Saves the copy of a brew that is repeated without its form. */
  public async repeat(copy: Brew): Promise<void> {
    const brew = await this.storeNew(copy);
    if (brew) {
      await this.followUps.run({ brew, flowProfileLost: false }, 'quickRepeat');
    }
  }

  /**
   * Stores an edited brew and its graph. Resolves undefined when it was not
   * stored, which the user knows then; brew and graph are as before. Where
   * the new graph cannot be kept, the brew is stored with its former one.
   */
  public async edit(edited: EditedBrew): Promise<SavedBrew | undefined> {
    const { brew, flow, formerGraph, photos } = edited;
    const note = this.noteOf(edited);
    // Editing empties nothing: a value stays when its field is off by now.
    writeBeansToSave(brew);
    const graph =
      flowPoints(flow) === 0
        ? 'none'
        : await this.flowFiles.replace(brew.getGraphPath(), flow, (path) =>
            this.storeEdited(brew, note, path),
          );
    let stored = graph !== 'notStored';
    if (graph === 'none') {
      stored = await this.storeEdited(brew, note);
    } else if (graph === 'notWritten') {
      // Resetting the form took the former graph out of the brew.
      stored = await this.storeEdited(brew, note, formerGraph);
    }
    if (!stored) {
      return undefined;
    }
    if (graph === 'none' && formerGraph !== brew.flow_profile) {
      await this.flowFiles.delete(formerGraph);
    }
    const flowProfileLost = graph !== 'none' && graph !== 'replaced';
    return { brew, flowProfileLost, photos };
  }

  /**
   * The note as it is to be stored. A brew whose form has no note gets no line
   * about its machine either, as nobody would have seen that it is stored.
   */
  private noteOf({ brew, machineNotes = [] }: BrewToSave): string {
    if (machineNotes.length === 0 || !this.showsNote(brew)) {
      return brew.note;
    }
    return [...(brew.note ? [brew.note] : []), ...machineNotes].join('\r\n');
  }

  private showsNote(brew: Brew): boolean {
    return managedBrewParameters(brew.getPreparation(), this.settings()).note;
  }

  /**
   * Resolves the brew as it is stored, or undefined when it was not, which
   * the user knows then.
   */
  private async storeNew(
    brew: Brew,
    options?: StorageAddOptions,
  ): Promise<Brew | undefined> {
    let entry: Brew | undefined;
    const stored = await storedOrReported(this.uiAlert, async () => {
      const added = await this.brewCommands.add(brew, options);
      entry = added.entry;
      if (!added.saved) {
        // Before the message, which would wait behind the spinner.
        await this.uiAlert.hideLoadingSpinner();
      }
      return added.saved;
    });
    return stored ? entry : undefined;
  }

  /**
   * Writes the graphs of a new brew and names them in it. Resolves false when
   * its own graph was lost, which keeps no brew from being stored.
   */
  private async keepGraphs(
    brew: Brew,
    { flow, reference }: NewBrew,
  ): Promise<boolean> {
    if (flowPoints(flow) === 0) {
      return true;
    }
    try {
      brew.flow_profile = await this.flowFiles.write(brew.getGraphPath(), flow);
    } catch (error) {
      this.uiLog.error('Brew - its graph could not be written', error);
      return false;
    }
    if (
      flowPoints(reference) > 0 &&
      brew.reference_flow_profile.type === REFERENCE_GRAPH_TYPE.NONE
    ) {
      await this.keepReference(brew, reference);
    }
    return true;
  }

  /** One that is lost is only logged: the graph of the brew itself is there. */
  private async keepReference(brew: Brew, flow: BrewFlow): Promise<void> {
    const none = brew.reference_flow_profile;
    brew.reference_flow_profile = {
      type: REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH,
      uuid: brew.config.uuid,
    };
    try {
      await this.flowFiles.write(
        brew.getGraphPath(BREW_GRAPH_TYPE.IMPORTED_GRAPH),
        flow,
      );
    } catch (error) {
      brew.reference_flow_profile = none;
      this.uiLog.error('Brew - its reference could not be written', error);
    }
  }

  /**
   * Adds the log of the machine to the note. Resolves false when it could not
   * be read, which keeps no brew from being stored.
   */
  private async keepMachineLog(
    brew: Brew,
    { readMachineLog }: NewBrew,
  ): Promise<boolean> {
    if (!readMachineLog) {
      return true;
    }
    try {
      const log = await withinTime(
        readMachineLog(),
        MACHINE_LOG_LIMIT_MS,
        'No log from the machine in time',
      );
      // Some machines keep none.
      if (log !== undefined) {
        brew.note += '\r\n' + JSON.stringify(log);
      }
      return true;
    } catch (error) {
      this.uiLog.error('Brew - the log of its machine is missing', error);
      return false;
    }
  }

  /**
   * Stores the brew with this note, and with the graph at `path` if it got one.
   * When that fails, the brew has the note and the graph from before.
   */
  private async storeEdited(
    brew: Brew,
    note: string,
    path = '',
  ): Promise<boolean> {
    const before = { flow_profile: brew.flow_profile, note: brew.note };
    let stored = false;
    try {
      brew.flow_profile = path || before.flow_profile;
      brew.note = note;
      stored = await storedOrReported(this.uiAlert, () =>
        this.brewCommands.update(brew, FROM_A_FORM),
      );
    } finally {
      if (!stored) {
        Object.assign(brew, before);
      }
    }
    return stored;
  }
}
