import { inject, Service } from '@angular/core';

import GRAPH_TRACKING from '../../data/tracking/graphTracking';
import { BrewUsageStore } from '../brews/brew-usage.store';
import { FlowFiles } from '../brews/flow-files';
import { DeleteCommands } from '../delete-commands';
import { DeleteChoice, UndoableDeletion } from '../delete-flow';
import {
  EquipmentActionRunner,
  EquipmentRef,
} from '../equipment-action-runner';
import { GraphCommands } from './graph-commands';

/** A reference curve as its actions name it, with its profile file. */
export interface GraphRef extends EquipmentRef {
  readonly path: string;
}

/**
 * Archiving, restoring and deleting a reference curve from its card, each
 * with Undo (`EquipmentActionRunner`). Deleting sets the brews brewed
 * against it to no reference, after a backup, and removes its file last, so
 * nothing points to a file that is gone.
 */
@Service()
export class GraphActionRunner extends EquipmentActionRunner {
  protected readonly commands = inject(GraphCommands);
  private readonly deletes = inject(DeleteCommands);
  private readonly flowFiles = inject(FlowFiles);
  private readonly usage = inject(BrewUsageStore);

  protected readonly tracking = GRAPH_TRACKING;
  protected readonly undoTexts = {
    archived: 'GRAPH_ARCHIVED_UNDO',
    unarchived: 'GRAPH_UNARCHIVED_UNDO',
    deleted: 'GRAPH_DELETED_UNDO',
  };

  /** No filter names a reference curve. */
  protected forget(): Promise<boolean> {
    return Promise.resolve(true);
  }

  /**
   * Deletes the curve once Undo is gone; with brews only after `ask` and a
   * backup of all data. `hidden` is called once the curve has left the
   * lists, while Undo is offered.
   */
  public delete(
    graph: GraphRef,
    ask: (brews: number) => Promise<DeleteChoice>,
    hidden: () => void = () => undefined,
  ): Promise<UndoableDeletion> {
    return this.remove(graph, {
      brews: () => this.usage.byGraph().get(graph.uuid)?.brews ?? 0,
      ask,
      run: async () => {
        const deletion = await this.deletes.deleteGraph(graph.uuid);
        if (deletion === 'deleted') {
          await this.flowFiles.delete(graph.path);
        }
        return deletion;
      },
      hidden,
    });
  }
}
