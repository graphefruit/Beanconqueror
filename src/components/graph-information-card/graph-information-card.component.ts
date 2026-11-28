import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Input,
  OnInit,
  Output,
  ViewChild,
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
  Platform,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { BrewFlow } from '../../classes/brew/brewFlow';
import { Graph } from '../../classes/graph/graph';
import { Settings } from '../../classes/settings/settings';
import { storedOrReported } from '../../classes/storedOrReported';
import GRAPH_TRACKING from '../../data/tracking/graphTracking';
import { LongPressDirective } from '../../directive/long-press.directive';
import { GRAPH_ACTION } from '../../enums/graph/graphAction';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UIGraphHelper } from '../../services/uiGraphHelper';
import { UIGraphStorage } from '../../services/uiGraphStorage.service';
import { UIHelper } from '../../services/uiHelper';
import { UILog } from '../../services/uiLog';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { UIToast } from '../../services/uiToast';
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
  changeDetection: ChangeDetectionStrategy.Eager,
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
export class GraphInformationCardComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly uiGraphStorage = inject(UIGraphStorage);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly platform = inject(Platform);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly translate = inject(TranslateService);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  protected readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiLog = inject(UILog);

  @Input() public graph: Graph;
  @Output() public graphAction: EventEmitter<any> = new EventEmitter();

  public settings: Settings;

  public radioSelection: string;

  public async ngOnInit() {
    this.settings = this.uiSettingsStorage.getSettings();
  }

  public async show() {
    await this.detail();
  }

  public async showActions(event): Promise<void> {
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
      this.graphAction.emit([role as GRAPH_ACTION, this.graph]);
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
        visible: this.graph.finished === false,
      }),
      popoverAction({
        role: GRAPH_ACTION.DELETE,
        translationKey: 'DELETE',
        icon: 'beanconqueror-delete',
      }),
    ];
  }

  private async internalAction(action: GRAPH_ACTION) {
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
  public async archive() {
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.ARCHIVE,
    );
    this.graph.finished = true;
    await this.uiGraphStorage.update(this.graph);
    this.uiToast.showInfoToast('TOAST_GRAPH_ARCHIVED_SUCCESSFULLY');
  }

  public async share() {
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.SHARE,
    );
    try {
      const flowData: BrewFlow = (await this.uiGraphHelper.readFlowProfile(
        this.graph.flow_profile,
      )) as BrewFlow;
      const exportData = {
        NAME: this.graph.name,
        NOTE: this.graph.note,
        DATA: flowData,
      };
      try {
        await this.uiHelper.exportJSON(
          this.graph.config.uuid + '_export.json',
          JSON.stringify(exportData),
          true,
        );
      } catch (ex) {}
    } catch (ex) {}
  }

  public async longPressEdit(event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    await this.edit();
    this.graphAction.emit([GRAPH_ACTION.EDIT, this.graph]);
  }

  public async edit() {
    await this.uiGraphHelper.editGraph(this.graph);
  }

  public async detail() {
    await this.uiGraphHelper.detailGraph(this.graph);
  }

  public async delete(): Promise<void> {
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
          (await this.uiGraphStorage.removeByObject(this.graph)) ||
          (this.uiGraphStorage.isRead() &&
            this.uiGraphStorage.getByUUID(this.graph.config.uuid) ===
              undefined);
        if (removed) {
          await this.deleteFlowProfile();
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
  private async deleteFlowProfile(): Promise<void> {
    if (!this.graph.flow_profile) {
      return;
    }
    try {
      await this.uiFileHelper.deleteInternalFile(this.graph.flow_profile);
    } catch (ex) {
      // After an import the path can be stored without the file.
      this.uiLog.warn('Graph - Delete - flow profile file not deleted', ex);
    }
  }
}
