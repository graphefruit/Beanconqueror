import { DecimalPipe, NgClass, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCol,
  IonGrid,
  IonIcon,
  IonLabel,
  IonRow,
  IonText,
  IonTitle,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { analyticsOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BrewFlow } from '../../classes/brew/brewFlow';
import { storedOrReported } from '../../classes/storedOrReported';
import { BREW_ACTION } from '../../enums/brews/brewAction';
import { FormatDatePipe } from '../../pipes/formatDate';
import { UIAlert } from '../../services/uiAlert';
import { UIExcel } from '../../services/uiExcel';
import { UIGraphHelper } from '../../services/uiGraphHelper';
import { UIHelper } from '../../services/uiHelper';
import { UIToast } from '../../services/uiToast';
import { VisualizerService } from '../../services/visualizerService/visualizer-service.service';
import { BaristamodeBrewCommands } from '../../stores/baristamode/baristamode-brew-commands';
import { toLegacyShot } from '../../stores/baristamode/baristamode-brew.store';
import { SettingsStore } from '../../stores/settings/settings.store';
import {
  ActionsPopoverComponent,
  popoverAction,
  PopoverAction,
} from '../actions-popover/actions-popover.component';
import { GraphDisplayCardComponent } from '../graph-display-card/graph-display-card.component';

@Component({
  selector: 'baristamode-brew-information',
  templateUrl: './baristamode-brew-information.component.html',
  styleUrls: ['./baristamode-brew-information.component.scss'],
  imports: [
    NgTemplateOutlet,
    NgClass,
    GraphDisplayCardComponent,
    DecimalPipe,
    TranslatePipe,
    FormatDatePipe,
    IonIcon,
    IonLabel,
    IonTitle,
    IonGrid,
    IonText,
    IonCard,
    IonCardContent,
    IonRow,
    IonCol,
    IonButton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class BaristamodeBrewInformationComponent {
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly modalCtrl = inject(ModalController);
  private readonly baristamodeBrewCommands = inject(BaristamodeBrewCommands);
  private readonly visualizerService = inject(VisualizerService);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiToast = inject(UIToast);
  private readonly uiExcel = inject(UIExcel);

  /** A copy of the shot, so its actions can format and upload it. */
  public readonly brew = input.required({ transform: toLegacyShot });

  public readonly settings = inject(SettingsStore).settings;

  /** The times as the settings format them; the shot reads them on its own. */
  public readonly formattedTimes = computed(() => {
    this.settings();
    const shot = this.brew();
    return {
      brew: shot.getFormattedTotalCoffeeBrewTime(),
      firstDrip: shot.getFormattedTotalCoffeeFirstDripTime(),
      blooming: shot.getFormattedTotalCoffeeBloomingTime(),
      quantityType: shot.getBrewBeverageQuantityTypeName(),
    };
  });

  private readonly brewCardContent = viewChild('brewCardContent', {
    read: ElementRef<HTMLElement>,
  });

  /** Undefined until the card on the first slide has been measured. */
  public readonly graphHeight = signal<number | undefined>(undefined);

  private readonly hasGraph = computed(() => !!this.brew().flow_profile);

  constructor() {
    addIcons({ analyticsOutline });
    // Runs again when a shot gets its graph after it is on screen (a freshly
    // recorded shot is added first and gets its flow profile afterwards),
    // because the card then moves onto the first slide.
    effect((onCleanup) => {
      const content = this.brewCardContent()?.nativeElement;
      if (!this.hasGraph() || !content) {
        return;
      }
      // Measured on the content of the first card: the slides stretch only
      // the card around it, so the graph cannot make it grow. The height is
      // the one the whole card measured before, with its bottom spacing (20)
      // and the spacer (10), less 50.
      const sizes = new ResizeObserver(() =>
        this.graphHeight.set(content.offsetHeight - 20),
      );
      sizes.observe(content);
      onCleanup(() => sizes.disconnect());
    });
  }

  public async showBrewGraph() {
    if (this.brew().flow_profile) {
      try {
        const flowData = await this.uiGraphHelper.readFlowProfile(
          this.brew().flow_profile,
        );
        await this.uiGraphHelper.detailGraphRawData(flowData);
      } catch (ex) {}
    }
  }

  public async showBrewActions(event): Promise<void> {
    event.stopPropagation();
    event.stopImmediatePropagation();
    const role = await ActionsPopoverComponent.pick(this.modalCtrl, {
      id: 'baristamode-brew-popover-actions',
      openedBy: event,
      items: this.buildBrewActions(),
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 1,
    });
    if (role !== undefined) {
      await this.internalBrewAction(role as BREW_ACTION);
    }
  }

  private buildBrewActions(): PopoverAction[] {
    const hasFlowProfile =
      !!this.brew().flow_profile && this.brew().flow_profile.length > 0;
    const hasVisualizerId = !!this.brew().customInformation?.visualizer_id;
    const canExportToVisualizer =
      hasFlowProfile &&
      this.settings().visualizer_active &&
      this.settings().visualizer_upload_automatic === false &&
      !!this.settings().visualizer_username &&
      !!this.settings().visualizer_password &&
      !hasVisualizerId;

    return [
      popoverAction({
        role: BREW_ACTION.SHOW_GRAPH,
        translationKey: 'SHOW_GRAPH',
        icon: 'analytics-outline',
        visible: !!this.brew().flow_profile,
      }),
      popoverAction({
        role: BREW_ACTION.DOWNLOAD_XLSX,
        translationKey: 'DOWNLOAD_XLSX',
        icon: 'download',
        visible: !!this.brew().flow_profile,
      }),
      popoverAction({
        role: BREW_ACTION.VISUALIZER,
        translationKey: 'MANUAL_EXPORT_TO_VISUALIZER',
        icon: 'beanconqueror-visualizer',
        visible: canExportToVisualizer,
      }),
      popoverAction({
        role: BREW_ACTION.SHOW_VISUALIZER,
        translationKey: 'SHOW_VISUALIZER',
        icon: 'beanconqueror-visualizer-logo',
        visible: hasVisualizerId,
      }),
      popoverAction({
        role: BREW_ACTION.DELETE,
        translationKey: 'POPOVER_BREWS_OPTION_DELETE',
        icon: 'beanconqueror-delete',
      }),
    ];
  }

  private async internalBrewAction(action: BREW_ACTION) {
    switch (action) {
      case BREW_ACTION.DELETE:
        await this.deleteBrew();
        break;
      case BREW_ACTION.VISUALIZER:
        await this.shareToVisualizer();
        break;
      case BREW_ACTION.SHOW_VISUALIZER:
        await this.showVisualizerShot();
        break;
      case BREW_ACTION.SHOW_GRAPH:
        await this.showBrewGraph();
        break;
      case BREW_ACTION.DOWNLOAD_XLSX:
        await this.downloadExcel();
        break;
      default:
        break;
    }
  }

  public async deleteBrew(): Promise<void> {
    const choice = await this.uiAlert.showConfirm(
      'DELETE_BREW_QUESTION',
      'SURE_QUESTION',
      true,
    );
    if (choice !== 'YES') {
      return;
    }
    const uuid = this.brew().config.uuid;
    if (
      await storedOrReported(this.uiAlert, () =>
        this.baristamodeBrewCommands.deleteShot(uuid),
      )
    ) {
      this.uiToast.showInfoToast('TOAST_BREW_DELETED_SUCCESSFULLY');
    }
  }

  public async shareToVisualizer() {
    await this.uiAlert.showLoadingSpinner();
    try {
      await this.visualizerService.uploadBaristamodeBrewToVisualizer(
        this.brew(),
      );
    } catch (ex) {}
    await this.uiAlert.hideLoadingSpinner();
  }

  public async showVisualizerShot() {
    this.uiHelper.openExternalWebpage(
      this.settings().visualizer_url +
        'shots/' +
        this.brew().customInformation.visualizer_id,
    );
  }

  public async downloadExcel() {
    if (this.brew().flow_profile) {
      try {
        const flowData = await this.uiGraphHelper.readFlowProfile(
          this.brew().flow_profile,
        );
        const brewFlow = new BrewFlow();
        Object.assign(brewFlow, flowData);
        await this.uiExcel.exportBrewFlowProfile(brewFlow);
      } catch (ex) {}
    }
  }
}
