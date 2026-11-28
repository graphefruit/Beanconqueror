import { inject, Service } from '@angular/core';

import { Platform } from '@ionic/angular';

import { BrewFlow } from '../../classes/brew/brewFlow';
import { storedOrReported } from '../../classes/storedOrReported';
import { IGraph } from '../../interfaces/graph/iGraph';
import type { UIAlert } from '../../services/uiAlert';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UIGraphHelper } from '../../services/uiGraphHelper';
import { UIGraphStorage } from '../../services/uiGraphStorage.service';
import { UILog } from '../../services/uiLog';
import { DeepReadonly } from '../core/read-only';
import { GraphStore, toLegacyGraph } from './graph.store';

/**
 * What became of saving a graph with a flow profile. After `profileNotSaved`
 * the profile file could not be written and nothing was stored.
 */
export type GraphSave = 'saved' | 'profileNotSaved' | 'notSaved';

/**
 * Runs a save of a graph and resolves whether it was stored. When it was
 * not, the user has got exactly one message: that of the storage, or one
 * that the flow profile or the graph could not be saved.
 */
export async function graphSavedOrReported(
  uiAlert: Pick<UIAlert, 'showMessage'>,
  save: () => Promise<GraphSave>,
): Promise<boolean> {
  let profileNotSaved = false;
  const stored = await storedOrReported(uiAlert, async () => {
    const result = await save();
    profileNotSaved = result === 'profileNotSaved';
    // Nothing went to the storage then, and the message is the one below.
    return result !== 'notSaved';
  });
  if (profileNotSaved) {
    await uiAlert.showMessage(
      'GRAPH_FLOW_PROFILE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    return false;
  }
  return stored;
}

/**
 * The writes of the graph library. A graph never points to a profile file
 * that is not written yet: a new profile goes to a file of its own first and
 * the graph gets its path with one save. When that save fails, the stored
 * graph and its profile are as they were. Asking, toasts and tracking stay
 * with the caller.
 */
@Service()
export class GraphCommands {
  private readonly graphs = inject(GraphStore);
  private readonly uiGraphStorage = inject(UIGraphStorage);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly platform = inject(Platform);
  private readonly uiLog = inject(UILog);

  /** The storage gives the new graph its uuid and time. */
  public async add(graph: IGraph, flow: BrewFlow): Promise<GraphSave> {
    let path: string | undefined;
    try {
      path = await this.writeProfile(flow);
    } catch (ex) {
      this.uiLog.error('Graph - Add - flow profile not saved', ex);
      return 'profileNotSaved';
    }
    const entry = toLegacyGraph(graph);
    entry.flow_profile = path ?? '';
    if ((await this.graphs.add(entry)) !== undefined) {
      return 'saved';
    }
    await this.deleteProfile(path);
    return 'notSaved';
  }

  /**
   * Stores name and note of the form, and `flow` as the new
   * profile when given; the file of the profile replaced is deleted after.
   * The change info stays the stored one and is counted up by the storage.
   */
  public async edit(graph: IGraph, flow?: BrewFlow): Promise<GraphSave> {
    let path: string | undefined;
    if (flow !== undefined) {
      try {
        path = await this.writeProfile(flow);
      } catch (ex) {
        this.uiLog.error('Graph - Edit - flow profile not saved', ex);
        return 'profileNotSaved';
      }
    }
    const { name, note } = graph;
    let replaced: string | undefined;
    const saved = await this.graphs.update(graph.config.uuid, (stored) => {
      Object.assign(stored, { name, note });
      if (path !== undefined) {
        replaced = stored.flow_profile;
        stored.flow_profile = path;
      }
    });
    await this.deleteProfile(saved ? replaced : path);
    return saved ? 'saved' : 'notSaved';
  }

  public archive(uuid: string): Promise<boolean> {
    return this.graphs.update(uuid, (graph) => {
      graph.finished = true;
    });
  }

  /**
   * The entry first, then its profile file, so a failure leaves a file too
   * many and never a graph without its file. Brews that use the graph as
   * reference keep pointing to it, as before. Resolves whether the graph is
   * gone.
   */
  public async delete(graph: DeepReadonly<IGraph>): Promise<boolean> {
    const uuid = graph.config.uuid;
    // A graph that a read collection no longer holds was already deleted,
    // e.g. from a stale card after an import: that is no failure.
    const gone =
      this.uiGraphStorage.isRead() &&
      this.uiGraphStorage.getByUUID(uuid) === undefined;
    if (!gone && !(await this.graphs.remove(uuid))) {
      return false;
    }
    await this.deleteProfile(graph.flow_profile);
    return true;
  }

  /**
   * Resolves the path of the new file, or undefined in the browser build: it
   * has no file system, and its forms show a bundled profile.
   */
  private async writeProfile(flow: BrewFlow): Promise<string | undefined> {
    if (!this.platform.is('capacitor')) {
      return undefined;
    }
    return this.uiGraphHelper.saveGraph(crypto.randomUUID(), flow);
  }

  private async deleteProfile(path: string | undefined): Promise<void> {
    if (!path) {
      return;
    }
    try {
      await this.uiFileHelper.deleteInternalFile(path);
    } catch (ex) {
      // After an import the path can be stored without the file.
      this.uiLog.warn('Graph - flow profile file not deleted', ex);
    }
  }
}
