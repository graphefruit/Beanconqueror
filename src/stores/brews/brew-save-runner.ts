import { inject, Service, WritableSignal } from '@angular/core';

import type { Brew } from '../../classes/brew/brew';
import type { BrewFlow } from '../../classes/brew/brewFlow';
import { StorageClass } from '../../classes/storageClass';
import { storedOrReported } from '../../classes/storedOrReported';
import { BREW_GRAPH_TYPE } from '../../enums/brews/brewGraphType';
import { REFERENCE_GRAPH_TYPE } from '../../enums/brews/referenceGraphType';
import { UIAlert } from '../../services/uiAlert';
import { UILog } from '../../services/uiLog';
import { writeBeansToSave } from './brew-bean-form-rules';
import { BrewCommands } from './brew-commands';
import { BrewFollowUps, SavedBrew, SaveWay } from './brew-follow-ups';
import { flowPoints } from './brew-form-rules';
import { FlowFiles } from './flow-files';

/** A new brew that is to be stored. */
export interface NewBrew extends Omit<SavedBrew, 'flowProfileLost'> {
  /** Names its files too: another try with the same one leaves none behind. */
  readonly uuid: string;
  /** Left out, the brew gets the time it is stored at. */
  readonly unixTimestamp?: number;
  readonly flow?: BrewFlow;
  /** The shot from Visualizer it was made against, which is stored nowhere yet. */
  readonly reference?: BrewFlow;
}

/** An edited brew that is to be stored in its place. */
export interface EditedBrew {
  readonly brew: Brew;
  readonly flow?: BrewFlow;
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
  readonly close: () => void;
}

/**
 * Saves brews and lets follow what has to: a new or an edited one from its
 * form. A failure before the save keeps the form open and stores nothing; one
 * after it changes nothing about the brew being saved.
 */
@Service()
export class BrewSaveRunner {
  private readonly brewCommands = inject(BrewCommands);
  private readonly followUps = inject(BrewFollowUps);
  private readonly flowFiles = inject(FlowFiles);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);

  /**
   * Saves the brew of a form. The form stays open with what was entered until
   * the brew is stored, and then closes whatever follows.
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
    try {
      await this.followUps.run(saved, form.way);
    } finally {
      form.close();
    }
  }

  /**
   * Stores a new brew with its graph. Resolves undefined when it was not
   * stored, which the user knows then; `toAdd` is as before, for another try.
   */
  public async add(toAdd: NewBrew): Promise<SavedBrew | undefined> {
    const { uuid, unixTimestamp, brewedAt, readMachineLog } = toAdd;
    const brew = StorageClass.cloneData(toAdd.brew);
    brew.config.uuid = uuid;
    const flowProfileLost = !(await this.keepGraphs(brew, toAdd));
    let entry = brew;
    const stored = await storedOrReported(this.uiAlert, async () => {
      const added = await this.brewCommands.add(brew, {
        uuid,
        unix_timestamp: unixTimestamp,
      });
      entry = added.entry;
      if (!added.saved) {
        // Before the message, which would wait behind the spinner.
        await this.uiAlert.hideLoadingSpinner();
      }
      return added.saved;
    });
    return stored
      ? { brew: entry, flowProfileLost, brewedAt, readMachineLog }
      : undefined;
  }

  /**
   * Stores an edited brew and its graph. Resolves undefined when it was not
   * stored, which the user knows then; brew and graph are as before.
   */
  public async edit({
    brew,
    flow,
    formerGraph,
  }: EditedBrew): Promise<SavedBrew | undefined> {
    // Editing empties nothing: a value stays when its field is off by now.
    writeBeansToSave(brew);
    const graph =
      flowPoints(flow) === 0
        ? 'none'
        : await this.flowFiles.replace(brew.getGraphPath(), flow, (path) =>
            this.storeEdited(brew, path),
          );
    // A graph that could not be written keeps no brew from being stored.
    const stored =
      graph === 'none' || graph === 'notWritten'
        ? await this.storeEdited(brew)
        : graph !== 'notStored';
    if (!stored) {
      return undefined;
    }
    if (formerGraph !== brew.flow_profile) {
      await this.flowFiles.delete(formerGraph);
    }
    return { brew, flowProfileLost: graph !== 'none' && graph !== 'replaced' };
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
   * Stores the brew, with the graph at `path` if it got one. When that fails,
   * the brew names the graph from before.
   */
  private async storeEdited(brew: Brew, path = ''): Promise<boolean> {
    const before = brew.flow_profile;
    let stored = false;
    try {
      brew.flow_profile = path || before;
      stored = await storedOrReported(this.uiAlert, () =>
        this.brewCommands.update(brew),
      );
    } finally {
      if (!stored) {
        brew.flow_profile = before;
      }
    }
    return stored;
  }
}
