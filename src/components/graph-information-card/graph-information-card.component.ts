import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';

import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCol,
  IonGrid,
  IonIcon,
  IonRow,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { BrewFlow } from '../../classes/brew/brewFlow';
import { storedOrReported } from '../../classes/storedOrReported';
import GRAPH_TRACKING from '../../data/tracking/graphTracking';
import { LongPressDirective } from '../../directive/long-press.directive';
import { GRAPH_ACTION } from '../../enums/graph/graphAction';
import { IGraph } from '../../interfaces/graph/iGraph';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UIGraphHelper } from '../../services/uiGraphHelper';
import { UIGraphStorage } from '../../services/uiGraphStorage.service';
import { UIHelper } from '../../services/uiHelper';
import { UILog } from '../../services/uiLog';
import { UIToast } from '../../services/uiToast';
import { DeepReadonly } from '../../stores/core/read-only';
import { toLegacyGraph } from '../../stores/graphs/graph.store';
import {
  ActionsPopoverComponent,
  popoverAction,
  PopoverAction,
} from '../actions-popover/actions-popover.component';
import { GraphDisplayCardComponent } from '../graph-display-card/graph-display-card.component';

@Component({
  selector: 'graph-information-card',
  templateUrl: './graph-information-card.component.html',
  styleUrls: ['./graph-information-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LongPressDirective,
    GraphDisplayCardComponent,
    TranslatePipe,
    IonCard,
    IonCardContent,
    IonGrid,
    IonRow,
    IonCol,
    IonButton,
    IonIcon,
  ],
})
export class GraphInformationCardComponent {
  private readonly modalController = inject(ModalController);
  private readonly uiGraphStorage = inject(UIGraphStorage);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiLog = inject(UILog);

  public readonly graph = input.required<DeepReadonly<IGraph>>();

  public async show(): Promise<void> {
    await this.detail();
  }

  public async showActions(event: Event): Promise<void> {
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const role = await ActionsPopoverComponent.pick(this.modalController, {
      id: 'graph-popover-actions',
      openedBy: event,
      items: this.buildGraphActions(),
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 0.75,
    });
    if (role !== undefined) {
      await this.internalAction(role as GRAPH_ACTION);
    }
  }

  private buildGraphActions(): PopoverAction[] {
    return [
      popoverAction({
        role: GRAPH_ACTION.DETAIL,
        translationKey: 'DETAIL',
        icon: 'beanconqueror-detail',
      }),
      popoverAction({
        role: GRAPH_ACTION.EDIT,
        translationKey: 'EDIT',
        icon: 'beanconqueror-edit',
      }),
      popoverAction({
        role: GRAPH_ACTION.SHARE,
        translationKey: 'SHARE',
        icon: 'share-social-outline',
      }),
      popoverAction({
        role: GRAPH_ACTION.ARCHIVE,
        translationKey: 'ARCHIVE',
        icon: 'beanconqueror-finished',
        visible: this.graph().finished === false,
      }),
      popoverAction({
        role: GRAPH_ACTION.DELETE,
        translationKey: 'DELETE',
        icon: 'beanconqueror-delete',
      }),
    ];
  }

  private async internalAction(action: GRAPH_ACTION): Promise<void> {
    switch (action) {
      case GRAPH_ACTION.DETAIL:
        await this.detail();
        break;
      case GRAPH_ACTION.EDIT:
        await this.edit();
        break;
      case GRAPH_ACTION.DELETE:
        await this.delete();
        break;
      case GRAPH_ACTION.ARCHIVE:
        await this.archive();
        break;
      case GRAPH_ACTION.SHARE:
        await this.share();
        break;
      default:
        break;
    }
  }

  public async archive(): Promise<void> {
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.ARCHIVE,
    );
    const graph = toLegacyGraph(this.graph());
    graph.finished = true;
    await this.uiGraphStorage.update(graph);
    this.uiToast.showInfoToast('TOAST_GRAPH_ARCHIVED_SUCCESSFULLY');
  }

  public async share(): Promise<void> {
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.SHARE,
    );
    const graph = this.graph();
    try {
      const flowData = (await this.uiGraphHelper.readFlowProfile(
        graph.flow_profile,
      )) as BrewFlow;
      const exportData = {
        NAME: graph.name,
        NOTE: graph.note,
        DATA: flowData,
      };
      try {
        await this.uiHelper.exportJSON(
          graph.config.uuid + '_export.json',
          JSON.stringify(exportData),
          true,
        );
      } catch (ex) {}
    } catch (ex) {}
  }

  public async longPressEdit(event: Event): Promise<void> {
    event.stopPropagation();
    event.stopImmediatePropagation();
    await this.edit();
  }

  public async edit(): Promise<void> {
    await this.uiGraphHelper.editGraph(toLegacyGraph(this.graph()));
  }

  public async detail(): Promise<void> {
    await this.uiGraphHelper.detailGraph(this.graph());
  }

  public async delete(): Promise<void> {
    // The graph when asked: the card can show another one meanwhile.
    const graph = this.graph();
    const choice = await this.uiAlert.showConfirm(
      'DELETE_GRAPH_QUESTION',
      'SURE_QUESTION',
      true,
    );
    if (choice !== 'YES') {
      return;
    }

    const deleted = await storedOrReported(this.uiAlert, () =>
      this.uiAlert.withLoadingSpinner(async () => {
        this.uiAnalytics.trackEvent(
          GRAPH_TRACKING.TITLE,
          GRAPH_TRACKING.ACTIONS.DELETE,
        );
        // A graph that a read collection no longer holds was already deleted,
        // e.g. from a stale card after an import: that is no failure.
        const removed =
          (await this.uiGraphStorage.removeByObject(graph)) ||
          (this.uiGraphStorage.isRead() &&
            this.uiGraphStorage.getByUUID(graph.config.uuid) === undefined);
        if (removed) {
          await this.deleteFlowProfile(graph.flow_profile);
        }
        return removed;
      }),
    );
    if (deleted) {
      this.uiToast.showInfoToast('TOAST_GRAPH_DELETED_SUCCESSFULLY');
    }
  }

  /**
   * Runs only after the graph was deleted, so a failure leaves a file too
   * many and never a graph without its file. Brews that use the graph as
   * reference keep pointing to it, as before.
   */
  private async deleteFlowProfile(path: string): Promise<void> {
    if (!path) {
      return;
    }
    try {
      await this.uiFileHelper.deleteInternalFile(path);
    } catch (ex) {
      // After an import the path can be stored without the file.
      this.uiLog.warn('Graph - Delete - flow profile file not deleted', ex);
    }
  }
}
