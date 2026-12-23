import { inject, Service } from '@angular/core';

import { BrewFlow } from '../../classes/brew/brewFlow';
import { storedOrReported } from '../../classes/storedOrReported';
import { IGraph } from '../../interfaces/graph/iGraph';
import type { UIAlert } from '../../services/uiAlert';
import { UILog } from '../../services/uiLog';
import { FlowFiles, GraphReplacement } from '../brews/flow-files';
import { DeepReadonly } from '../core/read-only';
import { GraphStore, toLegacyGraph } from './graph.store';

/**
 * What became of saving a graph with a flow profile. After `profileNotSaved`
 * the profile file could not be written and nothing was stored.
 */
export type GraphSave = 'saved' | 'profileNotSaved' | 'notSaved';

const GRAPH_SAVES: Readonly<Record<GraphReplacement, GraphSave>> = {
  replaced: 'saved',
  notStored: 'notSaved',
  notWritten: 'profileNotSaved',
  notReplaced: 'profileNotSaved',
};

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
 * they were; the log says where the graph could not be taken back. Asking,
 * toasts and tracking stay with the caller.
 */
@Service()
export class GraphCommands {
  private readonly graphs = inject(GraphStore);
  private readonly flowFiles = inject(FlowFiles);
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
    entry.config.uuid = uuid;
    let path: string;
    try {
      path = await this.flowFiles.write(entry.getGraphPath(), flow);
    } catch (ex) {
      this.uiLog.error('Graph - Add - flow profile not saved', ex);
      await this.takeBack(uuid);
      return 'profileNotSaved';
    }
    // The browser build has no file system; its forms show a bundled profile.
    if (path === '') {
      return 'saved';
    }
    if (
      await this.graphs.update(uuid, (stored) => {
        stored.flow_profile = path;
      })
    ) {
      return 'saved';
    }
    if (await this.takeBack(uuid)) {
      await this.flowFiles.delete(path);
    }
    return 'notSaved';
  }

  /**
   * Stores name and note of the form, and `flow` as the new profile when
   * given. Until the graph is saved its profile stays, so brews that use it as
   * reference never lose their curve; where the new profile then cannot take
   * its place, name and note go back too. The change info stays the stored one
   * and is counted up by the storage.
   */
  public async edit(graph: IGraph, flow?: BrewFlow): Promise<GraphSave> {
    const { name, note } = graph;
    const { uuid } = graph.config;
    let before: Pick<IGraph, 'name' | 'note' | 'flow_profile'>;
    const store = (path = '') =>
      this.graphs.update(uuid, (stored) => {
        const { flow_profile } = stored;
        before = { name: stored.name, note: stored.note, flow_profile };
        Object.assign(stored, {
          name,
          note,
          flow_profile: path || flow_profile,
        });
      });
    if (flow === undefined) {
      return (await store()) ? 'saved' : 'notSaved';
    }
    const profile = await this.flowFiles.replace(
      toLegacyGraph(graph).getGraphPath(),
      flow,
      store,
      () =>
        this.graphs.update(uuid, (stored) => {
          Object.assign(stored, before);
        }),
    );
    return GRAPH_SAVES[profile];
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
    await this.flowFiles.delete(graph.flow_profile);
    return true;
  }

  /** Removes a graph just added; resolves whether it is gone. */
  private async takeBack(uuid: string): Promise<boolean> {
    if (await this.graphs.remove(uuid)) {
      return true;
    }
    this.uiLog.error('Graph - Add - graph without its profile not taken back');
    return false;
  }
}
