import { inject, Service, signal } from '@angular/core';

import { ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  archiveOutline,
  arrowUndoOutline,
  pencilOutline,
  trashOutline,
} from 'ionicons/icons';

import { TranslateService } from '@ngx-translate/core';

import { BrewFlow } from '../../../classes/brew/brewFlow';
import {
  ActionSheetComponent,
  sheetGroupsOf,
} from '../../../components/ui/action-sheet/action-sheet.component';
import { DeleteSheetComponent } from '../../../components/ui/delete-sheet/delete-sheet.component';
import { addShareIcon } from '../../../components/ui/share-icon';
import GRAPH_TRACKING from '../../../data/tracking/graphTracking';
import { GRAPH_ACTION } from '../../../enums/graph/graphAction';
import { IGraph } from '../../../interfaces/graph/iGraph';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIGraphHelper } from '../../../services/uiGraphHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { DeleteChoice } from '../../../stores/delete-flow';
import { graphMenu } from '../../../stores/graphs/graph-action-rules';
import { GraphActionRunner } from '../../../stores/graphs/graph-action-runner';

/** Closing the system share sheet rejects with this; it is no failure. */
const SHARE_CANCELLED = /cancel/i;

/**
 * The menu "…" of a reference curve: shows the entries of `graphMenu` in
 * the sheet "More actions" and carries out the one picked.
 */
@Service()
export class GraphMenu {
  private readonly runner = inject(GraphActionRunner);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly translate = inject(TranslateService);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);

  public constructor() {
    // The icons of the sheet (graph-action-rules).
    addIcons({
      archiveOutline,
      arrowUndoOutline,
      pencilOutline,
      trashOutline,
    });
    addShareIcon();
  }

  /** Shows the sheet "More actions" of `graph`; the role of the entry picked. */
  public pick(graph: DeepReadonly<IGraph>): Promise<string | undefined> {
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const language = this.translate.getCurrentLang() ?? 'en';
    return ActionSheetComponent.pick(this.modalController, {
      id: 'graph-actions',
      title: graph.name,
      groups: signal(
        sheetGroupsOf(graphMenu(graph), (count) =>
          numberText(count, language, { max: 0 }),
        ),
      ),
      tablet: this.tabletLayout.tablet(),
    });
  }

  /**
   * Carries out `role`. `gone` is called once the curve has left the list it
   * was in: archived, restored, or hidden while deleting it can be undone.
   */
  public async run(
    graph: DeepReadonly<IGraph>,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    const ref = {
      uuid: graph.config.uuid,
      name: graph.name,
      path: graph.flow_profile,
    };
    switch (role as GRAPH_ACTION | undefined) {
      case GRAPH_ACTION.EDIT:
        await this.uiGraphHelper.editGraph(graph);
        break;
      case GRAPH_ACTION.SHARE:
        await this.share(graph);
        break;
      case GRAPH_ACTION.ARCHIVE:
        if (await this.runner.archive(ref)) {
          gone();
        }
        break;
      case GRAPH_ACTION.UNARCHIVE:
        if (await this.runner.unarchive(ref)) {
          gone();
        }
        break;
      case GRAPH_ACTION.DELETE: {
        // The card is hidden as soon as Undo is offered, and the focus moves
        // on then, not once the deletion is done.
        const result = await this.runner.delete(
          ref,
          (brews) => this.askDelete(graph, brews),
          gone,
        );
        if (result === 'archived') {
          gone();
        }
        break;
      }
      default:
        break;
    }
  }

  /**
   * Shares the curve as a file with its name and note, as the form reads
   * it back. A file that cannot be read or shared is reported; closing the
   * share sheet is not.
   */
  public async share(graph: DeepReadonly<IGraph>): Promise<void> {
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.SHARE,
    );
    try {
      const flow = (await this.uiGraphHelper.readFlowProfile(
        graph.flow_profile,
      )) as BrewFlow;
      await this.uiHelper.exportJSON(
        `${graph.config.uuid}_export.json`,
        JSON.stringify({ NAME: graph.name, NOTE: graph.note, DATA: flow }),
        true,
      );
    } catch (error) {
      if (SHARE_CANCELLED.test((error as Error)?.message ?? '')) {
        return;
      }
      this.uiLog.error('Graph - Share - failed', error);
      await this.uiAlert.showMessage(
        'GRAPH_SHARE_FAILED',
        undefined,
        undefined,
        true,
      );
    }
  }

  /** "Used in N brews": they have no reference afterwards. */
  private askDelete(
    graph: DeepReadonly<IGraph>,
    brews: number,
  ): Promise<DeleteChoice> {
    return DeleteSheetComponent.ask(
      this.modalController,
      this.translate,
      this.tabletLayout.tablet(),
      {
        brews,
        deletePlural: 'GRAPH_DELETE_SHEET_DELETE',
        textPlural: 'GRAPH_DELETE_SHEET_TEXT',
        params: { name: graph.name },
        archived: graph.finished,
        cancel: true,
      },
    );
  }
}
