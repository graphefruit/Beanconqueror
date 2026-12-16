import { KeyValuePipe, NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';

import {
  AlertController,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonChip,
  IonCol,
  IonContent,
  IonFooter,
  IonGrid,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonPopover,
  IonRow,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  clipboardOutline,
  create,
  cutOutline,
  download,
  expandOutline,
  globeOutline,
  shareSocialOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Chart, ChartConfiguration } from 'chart.js';
import moment from 'moment';

import {
  aroundBlockGroups,
  BREW_DETAIL_FIELDS,
  brewFieldGroups,
  brewFieldLayout,
} from '../../../brew-session/rules/brewFieldLayout';
import { Brew } from '../../../classes/brew/brew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { BrewGraphViewComponent } from '../../../components/brews/graph/brew-graph-view/brew-graph-view.component';
import { brewMarksIn } from '../../../components/brews/graph/brew-marks';
import { FlowProfileReader } from '../../../components/brews/graph/flow-profile-reader.service';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { PhotoViewComponent } from '../../../components/photo-view/photo-view.component';
import BREW_TRACKING from '../../../data/tracking/brewTracking';
import { ItemButtonDirective } from '../../../directive/item-button.directive';
import { BREW_FUNCTION_PIPE_ENUM } from '../../../enums/brews/brewFunctionPipe';
import { brewQuantityTypeName } from '../../../enums/brews/brewQuantityTypes';
import { MILL_FUNCTION_PIPE_ENUM } from '../../../enums/mills/millFunctionPipe';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { BrewFunction } from '../../../pipes/brew/brewFunction';
import { MillFunction } from '../../../pipes/mill/millFunction';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { ShareService } from '../../../services/shareService/share-service.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIExcel } from '../../../services/uiExcel';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIGraphHelper } from '../../../services/uiGraphHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UIMillHelper } from '../../../services/uiMillHelper';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import { BrewCardField } from '../../../stores/brews/brew-card-rules';
import { BrewCommands } from '../../../stores/brews/brew-commands';
import {
  applyFlowCut,
  beforeCutPathOf,
  FlowCutSave,
} from '../../../stores/brews/flow-cut-rules';
import { averageFlow, peakFlow } from '../../../stores/brews/flow-stats-rules';
import {
  amountText,
  dayText,
  grindText,
  millSpeedText,
  noValue,
  ratingText,
} from '../../../stores/core/value-text';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { VesselTextPipe } from '../../vessel/vessel-text.pipe';
import {
  brewCardText,
  BrewCardWords,
  msDigitsOf,
} from '../brew-card/brew-card-texts';
import { BrewPopoverCutComponent } from '../brew-popover-cut/brew-popover-cut.component';
import { BrewPopoverExtractionComponent } from '../brew-popover-extraction/brew-popover-extraction.component';

/**
 * Lays out a brew whose preparation method is gone, as `getPreparation()`
 * does. Made on first use: the class of a method reaches this file through
 * its helpers, so it may not be defined yet while this file loads.
 */
let noPreparation: Preparation | undefined;

@Component({
  selector: 'brew-detail',
  templateUrl: './brew-detail.component.html',
  styleUrls: ['./brew-detail.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    ItemButtonDirective,
    BrewGraphViewComponent,
    PhotoViewComponent,
    KeyValuePipe,
    TranslatePipe,
    ToFixedPipe,
    BrewFunction,
    MillFunction,
    HeaderComponent,
    HeaderDismissButtonComponent,
    HeaderButtonComponent,
    IonHeader,
    IonButton,
    IonIcon,
    IonContent,
    IonCard,
    IonItem,
    IonLabel,
    IonChip,
    IonGrid,
    IonRow,
    IonCol,
    IonCardHeader,
    IonCardContent,
    IonPopover,
    IonList,
    IonFooter,
    VesselTextPipe,
  ],
})
export class BrewDetailComponent {
  private readonly modalController = inject(ModalController);
  uiHelper = inject(UIHelper);
  readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiExcel = inject(UIExcel);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiMillHelper = inject(UIMillHelper);
  private readonly translate = inject(TranslateService);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly platform = inject(Platform);
  private readonly alertCtrl = inject(AlertController);
  private readonly uiLog = inject(UILog);
  private readonly shareService = inject(ShareService);
  private readonly brewCommands = inject(BrewCommands);
  private readonly flowProfileReader = inject(FlowProfileReader);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly visualizer = inject(VisualizerService);

  public static readonly COMPONENT_ID = 'brew-detail';
  public PREPARATION_STYLE_TYPE = PREPARATION_STYLE_TYPE;
  public readonly brew = input<IBrew>();
  /**
   * The shown brew; a new instance after each change. Taken from the input at
   * once: repeat and edit in the header can be tapped while the modal still
   * opens.
   */
  public readonly data = linkedSignal(() => {
    const data = new Brew();
    const brew = this.brew();
    if (brew) {
      data.initializeByObject(this.uiHelper.copyData(brew));
    }
    return data;
  });

  private readonly cuppingChart =
    viewChild<ElementRef<HTMLCanvasElement>>('cuppingChart');
  public readonly loaded = signal(false);

  /** The graph of the brew as read from its file; undefined while it is read. */
  protected readonly flow = signal<BrewFlow | null | undefined>(undefined);
  protected readonly reference = signal<BrewFlow | null>(null);
  protected readonly avgFlow = computed(() => averageFlow(this.flow()));
  protected readonly peakFlow = computed(() => peakFlow(this.flow()));
  private readonly graphView = viewChild(BrewGraphViewComponent);
  protected readonly graphMarks = computed(() =>
    brewMarksIn(this.translate, this.data()),
  );

  protected readonly choosenPreparation = computed(() =>
    this.data().getPreparation(),
  );
  protected readonly mill = computed(() => this.data().getMill());
  private readonly beanNames = inject(BrewBeanNames);
  protected readonly beans = computed(() => this.beanNames.view(this.data()));
  protected readonly uiShowCupping = computed(() =>
    this.uiBrewHelper.showCupping(this.data()),
  );

  private readonly shownSettings = inject(SettingsStore).settings;
  private readonly language = appLanguage();
  private readonly t = appText();
  /** The values of the brew, written as its card writes them; a dash for none. */
  protected readonly texts = computed(() => {
    const brew = this.data();
    const settings = this.shownSettings();
    const language = this.language();
    const words: BrewCardWords = {
      language,
      t: this.t,
      ratingMax: settings.brew_rating,
      ratingSteps: settings.brew_rating_steps,
      msDigits: msDigitsOf(settings),
    };
    const espresso =
      brew.getPreparation().style_type === PREPARATION_STYLE_TYPE.ESPRESSO;
    const none = noValue(this.t).shown;
    const card = (field: BrewCardField) =>
      brewCardText(brew, field, espresso, words)?.shown ?? none;
    const amount = (value: number, type: string) =>
      amountText(value, brewQuantityTypeName(type), language) || none;
    const made = brew.config.unix_timestamp;
    return {
      grind_size:
        grindText(
          brew.grind_size,
          brew.mill ? this.mill() : undefined,
          language,
          this.t,
        )?.shown ?? '',
      grind_weight: card('grind_weight'),
      bean_weight_in: card('bean_weight_in'),
      brew_temperature: card('brew_temperature'),
      ratio: card('ratio'),
      mill_speed:
        millSpeedText(brew.mill_speed, language, this.t)?.shown ?? none,
      mill_timer: card('mill_timer'),
      brew_temperature_time: card('brew_temperature_time'),
      brew_time: card('brew_time'),
      coffee_blooming_time: card('coffee_blooming_time'),
      coffee_first_drip_time: card('coffee_first_drip_time'),
      brew_quantity: amount(brew.brew_quantity, brew.brew_quantity_type),
      brew_beverage_quantity: amount(
        brew.brew_beverage_quantity,
        brew.brew_beverage_quantity_type,
      ),
      rating: ratingText(
        brew.rating,
        settings.brew_rating,
        settings.brew_rating_steps,
        language,
        this.t,
      ).shown,
      created: `${dayText(made, moment(), this.t, true).shown}\u00a0${moment.unix(made).format('HH:mm')}`,
    };
  });
  private readonly preparations = inject(PreparationStore).entries;
  /**
   * The shown fields, in the configured order, with the place of the machine
   * among them. They follow
   * changes of settings and preparation while the details are open, e.g. when
   * the brew is edited from here.
   */
  protected readonly brewFields = computed(() => {
    const uuid = this.data().method_of_preparation;
    const preparation =
      this.preparations().find((entry) => entry.config.uuid === uuid) ??
      (noPreparation ??= new Preparation());
    return brewFieldLayout(
      BREW_DETAIL_FIELDS,
      this.shownSettings(),
      preparation,
    );
  });
  /** The machine of a Sanremo brew stands among the fields. */
  protected readonly machineShown = computed(
    () =>
      this.data()?.preparationDeviceBrew?.type ===
      PreparationDeviceType.SANREMO_YOU,
  );
  /**
   * The fields before and after the machine; without it they are one card,
   * as in the form (V5 T6 point 4).
   */
  protected readonly fields = computed(() =>
    this.machineShown()
      ? aroundBlockGroups(brewFieldGroups(this.brewFields()))
      : {
          before: [],
          after: brewFieldGroups(
            this.brewFields().filter((key) => key !== 'blocks'),
          ),
        },
  );
  /** The rows the creation date ends, unless the last card is a grid. */
  protected readonly lastRows = computed(() => {
    const last = this.fields().after.at(-1);
    return last?.kind === 'rows' ? last.keys : [];
  });

  constructor() {
    this.drawCuppingChart();
    addIcons({
      create,
      globeOutline,
      download,
      shareSocialOutline,
      expandOutline,
      clipboardOutline,
      cutOutline,
    });
  }
  /**
   * Draws the tasting chart once its canvas is shown, anew for each shown
   * brew (after an edit), on the canvas that brew is shown with.
   */
  private drawCuppingChart(): void {
    afterRenderEffect((onCleanup) => {
      const canvas = this.cuppingChart()?.nativeElement;
      const data = this.data();
      if (!canvas) {
        return;
      }
      const chart = new Chart(
        canvas,
        // The helper builds the configuration without the types of Chart.js.
        this.uiBrewHelper.getCuppingChartData(
          data,
        ) as unknown as ChartConfiguration,
      );
      onCleanup(() => chart.destroy());
    });
  }
  public openURL(_url: string) {
    if (_url) {
      this.uiHelper.openExternalWebpage(_url);
    }
  }

  public async ionViewDidEnter() {
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.DETAIL,
    );
    this.loaded.set(true);
    await this.loadFlow();
  }

  /** Reads the graph of the brew with the reference it was made against. */
  private async loadFlow(): Promise<void> {
    if (!this.data().flow_profile) {
      this.flow.set(null);
      this.reference.set(null);
      return;
    }
    const [flow, reference] = await Promise.all([
      this.flowProfileReader.read(this.data().flow_profile),
      this.flowProfileReader.readReference(this.data()),
    ]);
    this.flow.set(flow);
    this.reference.set(reference.flow);
  }

  public copyNotesToClipboard() {
    this.uiHelper.copyToClipboard(this.data().note);
  }
  public async detailBean(uuid = this.data().bean) {
    const bean =
      this.data()
        .getBeans()
        .find((_bean) => _bean.config.uuid === uuid) ?? this.data().getBean();
    await this.uiBeanHelper.detailBean(bean);
  }
  public async detailPreparation() {
    await this.uiPreparationHelper.detailPreparation(
      this.data().getPreparation(),
    );
  }
  public async detailMill() {
    await this.uiMillHelper.detailMill(this.data().getMill());
  }

  public dismiss(): void {
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BrewDetailComponent.COMPONENT_ID,
    );
  }

  public async repeat() {
    await this.uiBrewHelper.repeatBrew(this.data());
  }
  public async edit() {
    const returningBrew: Brew = await this.uiBrewHelper.editBrew(this.data());
    if (returningBrew) {
      this.data.set(returningBrew);
      // Editing can replace the graph or its reference.
      await this.loadFlow();
    }
  }
  /** Shows the graph large, with its chips and the time slider. */
  public async maximizeFlowGraph() {
    await this.uiGraphHelper.detailBrewGraph(this.data());
  }

  public async shareFlowProfile() {
    let shared = false;
    try {
      const view = this.graphView();
      if (view) {
        shared = await this.shareService.shareFile(
          '',
          await view.exportImage(),
        );
      }
    } catch (err) {
      this.uiLog.error('Cant share profilechart', err);
    }
    if (!shared) {
      await this.uiAlert.showMessage(
        'SHARE_FLOW_PROFILE_FAILED',
        undefined,
        undefined,
        true,
      );
    }
  }

  public async downloadVisualizerProfile() {
    const vS = this.visualizer.toVisualizer(
      this.data(),
      this.flow() ?? new BrewFlow(),
    );
    try {
      await this.uiHelper.exportJSON(
        this.data().config.uuid + '_visualizer.json',
        JSON.stringify(vS),
        true,
      );
    } catch (error) {
      // The share plugin rejects with this text when the sheet is closed.
      if ((error as Error)?.message === 'Share canceled') {
        return;
      }
      this.uiLog.error('Visualizer profile export failed', error);
      await this.uiAlert.showMessageWithDetails('EXPORT_FAILED', error);
    }
  }

  public async downloadJSONProfile() {
    if (this.data().flow_profile !== '') {
      const jsonParsed = await this.uiFileHelper.readInternalJSONFile(
        this.data().flow_profile,
      );
      const filename: string =
        'Beanconqueror_Flowprofile_JSON_' +
        moment().format('HH_mm_ss_DD_MM_YYYY').toString() +
        '.json';
      await this.uiHelper.exportJSON(
        filename,
        JSON.stringify(jsonParsed),
        true,
      );
      // No popup needed anymore, because we share the file now
      /*if (this.platform.is('android')) {
              const alert = await this.alertCtrl.create({
                header: this.translate.instant('DOWNLOADED'),
                subHeader: this.translate.instant('FILE_DOWNLOADED_SUCCESSFULLY', {
                  fileName: filename,
                }),
                buttons: ['OK'],
              });
              await alert.present();
            }*/
    }
  }
  public async downloadFlowProfile() {
    await this.uiExcel.exportBrewFlowProfile(this.flow() ?? new BrewFlow());
  }

  public async showExtractionChart(event): Promise<void> {
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.EXTRACTION_GRAPH,
    );
    const popover = await this.modalController.create({
      component: BrewPopoverExtractionComponent,
      animated: true,
      componentProps: { brew: this.data() },
      id: BrewPopoverExtractionComponent.COMPONENT_ID,
      cssClass: 'popover-extraction',
      initialBreakpoint: 1,
    });
    await popover.present();
    await popover.onWillDismiss();
  }

  private async readDummyFlowProfile(): Promise<unknown> {
    return (
      await import('../../../assets/BeanconquerorFlowTestDataSecond.json')
    ).default;
  }

  public async cutFlowProfile(event): Promise<void> {
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (!this.data().flow_profile) {
      return;
    }

    let flowProfile;
    try {
      if (!this.platform.is('capacitor')) {
        flowProfile = await this.readDummyFlowProfile();
      } else {
        flowProfile = await this.uiFileHelper.readInternalJSONFile(
          this.data().flow_profile,
        );
      }
    } catch (ex) {
      this.uiLog.error('Cant read flow profile for cutting ' + ex.message);
      return;
    }

    if (!flowProfile) {
      return;
    }

    const popover = await this.modalController.create({
      component: BrewPopoverCutComponent,
      animated: true,
      componentProps: {
        brew: this.data(),
        flowProfile: flowProfile,
      },
      id: BrewPopoverCutComponent.COMPONENT_ID,
      cssClass: 'popover-cut',
    });

    await popover.present();
    const result = await popover.onWillDismiss();

    if (result.role === 'save' && result.data) {
      await this.saveFlowCut(result.data);
    }
  }

  /**
   * Writes the cut flow profile and then the brew, so that file and brew
   * never disagree: when one of them fails, both stay as they were. The
   * profile from before is kept beside it; it is no attachment of the brew,
   * so export, sync and the attachment manifest leave it out.
   */
  private async saveFlowCut(cut: FlowCutSave): Promise<void> {
    const path = this.data().flow_profile;
    const beforeCutPath = beforeCutPathOf(path);
    // The browser shows a sample profile and has no file to write.
    const writesFile = this.platform.is('capacitor');
    if (writesFile) {
      try {
        await this.uiFileHelper.replaceInternalFileKeepingCopy(
          JSON.stringify(cut.flowProfile),
          path,
          beforeCutPath,
        );
      } catch (ex) {
        this.uiLog.error('Failed to write cut flow profile: ' + ex?.message);
        await this.showFlowCutFailed();
        return;
      }
    }

    const updatedData = new Brew();
    updatedData.initializeByObject(this.data());
    applyFlowCut(updatedData, cut);
    if (!(await this.brewCommands.cutFlow(updatedData.config.uuid, cut))) {
      if (writesFile) {
        try {
          // A move, not a copy: it needs no space on a full disk, where
          // saving the brew most likely failed.
          await this.uiFileHelper.renameInternalFile(beforeCutPath, path);
        } catch (ex) {
          this.uiLog.error(
            'Failed to restore cut flow profile: ' + ex?.message,
          );
        }
      }
      await this.showFlowCutFailed();
      return;
    }
    this.data.set(updatedData);
    this.flow.set(cut.flowProfile);
  }

  private showFlowCutFailed(): Promise<void> {
    return this.uiAlert.showMessage(
      'CUT_FLOW_PROFILE_SAVE_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    );
  }

  protected readonly BREW_FUNCTION_PIPE_ENUM = BREW_FUNCTION_PIPE_ENUM;
  protected readonly MILL_FUNCTION_PIPE_ENUM = MILL_FUNCTION_PIPE_ENUM;
  protected readonly PREPARATION_DEVICE_TYPE_ENUM = PreparationDeviceType;
  protected readonly SanremoYOUMode = SanremoYOUMode;
}
