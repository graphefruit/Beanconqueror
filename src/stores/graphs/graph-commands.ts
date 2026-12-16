import { inject, Service } from '@angular/core';

import { Platform } from '@ionic/angular';

import { BrewFlow } from '../../classes/brew/brewFlow';
import { storedOrReported } from '../../classes/storedOrReported';
import { IGraph } from '../../interfaces/graph/iGraph';
import type { UIAlert } from '../../services/uiAlert';
import { UIFileHelper } from '../../services/uiFileHelper';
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
 * The writes of the graph library. The profile file of a graph is always
 * `graphs/<uuid>_flow_profile.json` (`Graph.getGraphPath()`): brews that use
 * the graph as reference and the import read it there, not from
 * `flow_profile`. When a save fails, the stored graph and its profile are as
 * they were. Asking, toasts and tracking stay with the caller.
 */
@Service()
export class GraphCommands {
  private readonly graphs = inject(GraphStore);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly platform = inject(Platform);
  private readonly uiLog = inject(UILog);

  /**
   * The storage gives the new graph its uuid and time, and the file is named
   * after that uuid: so the graph is added first and gets the path of its
   * written profile with a second save. When the file or that save fails,
   * the graph is taken back.
   */
  public async add(graph: IGraph, flow: BrewFlow): Promise<GraphSave> {
    const entry = toLegacyGraph(graph);
    entry.flow_profile = '';
    const uuid = await this.graphs.add(entry);
    if (uuid === undefined) {
      return 'notSaved';
    }
    // The browser build has no file system; its forms show a bundled profile.
    if (!this.platform.is('capacitor')) {
      return 'saved';
    }
    entry.config.uuid = uuid;
    const path = entry.getGraphPath();
    try {
      await this.writeProfile(path, flow);
    } catch (ex) {
      this.uiLog.error('Graph - Add - flow profile not saved', ex);
      await this.takeBack(uuid);
      return 'profileNotSaved';
    }
    if (
      await this.graphs.update(uuid, (stored) => {
        stored.flow_profile = path;
      })
    ) {
      return 'saved';
    }
    if (await this.takeBack(uuid)) {
      await this.deleteProfile(path);
    }
    return 'notSaved';
  }

  /**
   * Stores name and note of the form, and `flow` as the new profile when
   * given. The file from before is kept beside it until the graph is saved
   * and moved back when that save fails, so brews that use the graph as
   * reference never lose their curve. The change info stays the stored one
   * and is counted up by the storage.
   */
  public async edit(graph: IGraph, flow?: BrewFlow): Promise<GraphSave> {
    const { name, note } = graph;
    const uuid = graph.config.uuid;
    if (flow === undefined || !this.platform.is('capacitor')) {
      const saved = await this.graphs.update(uuid, (stored) => {
        Object.assign(stored, { name, note });
      });
      return saved ? 'saved' : 'notSaved';
    }
    const path = toLegacyGraph(graph).getGraphPath();
    const copyPath = path.replace(/\.json$/, '.before-edit.json');
    let hadFile: boolean;
    try {
      hadFile = (await this.uiFileHelper.statInternalFile(path)) !== undefined;
      if (hadFile) {
        await this.uiFileHelper.replaceInternalFileKeepingCopy(
          JSON.stringify(flow),
          path,
          copyPath,
        );
      } else {
        await this.writeProfile(path, flow);
      }
    } catch (ex) {
      this.uiLog.error('Graph - Edit - flow profile not saved', ex);
      return 'profileNotSaved';
    }
    const saved = await this.graphs.update(uuid, (stored) => {
      Object.assign(stored, { name, note, flow_profile: path });
    });
    try {
      if (saved) {
        if (hadFile) {
          await this.uiFileHelper.deleteInternalFile(copyPath);
        }
      } else if (hadFile) {
        // A move, not a copy: it needs no space on a full disk.
        await this.uiFileHelper.renameInternalFile(copyPath, path);
      } else {
        await this.uiFileHelper.deleteInternalFile(path);
      }
    } catch (ex) {
      this.uiLog.error(
        'Graph - Edit - flow profile from before not restored',
        ex,
      );
    }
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
      this.graphs.isRead() &&
      !this.graphs.entries().some((stored) => stored.config.uuid === uuid);
    if (!gone && !(await this.graphs.remove(uuid))) {
      return false;
    }
    await this.deleteProfile(graph.flow_profile);
    return true;
  }

  /** Replaces the file whole, so a crash keeps the one from before. */
  private writeProfile(path: string, flow: BrewFlow): Promise<void> {
    return this.uiFileHelper.replaceInternalFileFromText(
      JSON.stringify(flow),
      path,
    );
  }

  /** Removes a graph just added; resolves whether it is gone. */
  private async takeBack(uuid: string): Promise<boolean> {
    if (await this.graphs.remove(uuid)) {
      return true;
    }
    this.uiLog.error('Graph - Add - graph without its profile not taken back');
    return false;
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
