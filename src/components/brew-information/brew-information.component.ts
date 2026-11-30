import { DecimalPipe, NgClass, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonChip,
  IonCol,
  IonGrid,
  IonIcon,
  IonItem,
  IonLabel,
  IonRow,
  IonText,
  IonTitle,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  analyticsOutline,
  archive,
  heart,
  snowOutline,
  trophy,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { NgxStarsComponent, NgxStarsModule } from 'ngx-stars';

import { Brew } from '../../classes/brew/brew';
import { storedOrReported } from '../../classes/storedOrReported';
import BREW_TRACKING from '../../data/tracking/brewTracking';
import { ChipButtonDirective } from '../../directive/chip-button.directive';
import { LongPressDirective } from '../../directive/long-press.directive';
import { StarsNameDirective } from '../../directive/stars-name.directive';
import { BEAN_FUNCTION_PIPE_ENUM } from '../../enums/beans/beanFunctionPipe';
import { BREW_ACTION } from '../../enums/brews/brewAction';
import { BREW_DISPLAY_IMAGE_TYPE } from '../../enums/brews/brewDisplayImageType';
import { BREW_FUNCTION_PIPE_ENUM } from '../../enums/brews/brewFunctionPipe';
import { BREW_QUANTITY_TYPES_ENUM } from '../../enums/brews/brewQuantityTypes';
import { PREPARATION_FUNCTION_PIPE_ENUM } from '../../enums/preparations/preparationFunctionPipe';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { BeanFunction } from '../../pipes/bean/beanFunction';
import { BrewFieldVisiblePipe } from '../../pipes/brew/brewFieldVisible';
import { BrewFunction } from '../../pipes/brew/brewFunction';
import { FormatDatePipe } from '../../pipes/formatDate';
import { PreparationFunction } from '../../pipes/preparation/preparationFunction';
import { ToFixedPipe } from '../../pipes/toFixed';
import { BrewBeanNames } from '../../services/brewBeanNames/brew-bean-names';
import { buildBrewImportProvenanceChip } from '../../services/brewImport/brew-import-provenance';
import { BrewTrackingService } from '../../services/brewTracking/brew-tracking.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIGraphHelper } from '../../services/uiGraphHelper';
import { UIHealthKit } from '../../services/uiHealthKit';
import { UIHelper } from '../../services/uiHelper';
import { UIImage } from '../../services/uiImage';
import { UIToast } from '../../services/uiToast';
import { VisualizerService } from '../../services/visualizerService/visualizer-service.service';
import { shareOfBean } from '../../stores/brews/brew-bean-names';
import { BrewCommands } from '../../stores/brews/brew-commands';
import { DeleteCommands } from '../../stores/delete-commands';
import { SettingsStore } from '../../stores/settings/settings.store';
import {
  ActionsPopoverComponent,
  popoverAction,
  PopoverAction,
} from '../actions-popover/actions-popover.component';
import { AsyncImageComponent } from '../async-image/async-image.component';
import { BrewShareComponent } from '../brew-share/brew-share.component';
import { GraphDisplayCardComponent } from '../graph-display-card/graph-display-card.component';

@Component({
  selector: 'brew-information',
  templateUrl: './brew-information.component.html',
  styleUrls: [
    './brew-information.component.scss',
    '../../theme/variables.scss',
  ],
  imports: [
    NgTemplateOutlet,
    GraphDisplayCardComponent,
    LongPressDirective,
    NgClass,
    AsyncImageComponent,
    NgxStarsModule,
    StarsNameDirective,
    DecimalPipe,
    TranslatePipe,
    FormatDatePipe,
    ToFixedPipe,
    BrewFieldVisiblePipe,
    BrewFunction,
    BeanFunction,
    PreparationFunction,
    IonButton,
    IonIcon,
    IonBadge,
    IonLabel,
    IonTitle,
    IonGrid,
    IonItem,
    IonText,
    IonCard,
    IonCardContent,
    IonRow,
    IonCol,
    IonChip,
    ChipButtonDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class BrewInformationComponent implements OnInit {
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly settingsStore = inject(SettingsStore);
  readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly brewCommands = inject(BrewCommands);
  private readonly deleteCommands = inject(DeleteCommands);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiImage = inject(UIImage);
  private readonly modalCtrl = inject(ModalController);
  readonly uiHelper = inject(UIHelper);
  private readonly translate = inject(TranslateService);
  private readonly brewTracking = inject(BrewTrackingService);
  private readonly uiHealthKit = inject(UIHealthKit);
  private readonly visualizerService = inject(VisualizerService);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly beanNames = inject(BrewBeanNames);

  constructor() {
    addIcons({
      analyticsOutline,
      archive,
      heart,
      snowOutline,
      trophy,
    });
    // The stars take their input only when they are created.
    effect(() => {
      const rating = this.brew().rating;
      if (rating > 0) {
        this.brewStars()?.setRating(rating);
      }
    });
  }

  /**
   * Hosts hand in a new instance after every change of the brew, the
   * settings or the entries it names, so the card reads them from it.
   */
  public readonly brew = input.required<Brew>();
  public readonly layout = input('brew');
  public readonly collapsed = input(false);
  /** The bean whose brews are listed: the card shows its share of the dose. */
  public readonly forBean = input('');
  public readonly brewAction = output<[BREW_ACTION, Brew]>();

  private readonly brewInformationContainer = viewChild(
    'brewInformationContainer',
    { read: ElementRef },
  );
  private readonly brewStars = viewChild('brewStars', {
    read: NgxStarsComponent,
  });

  public PREPARATION_STYLE_TYPE = PREPARATION_STYLE_TYPE;
  public brewQuantityEnum = BREW_QUANTITY_TYPES_ENUM;

  public readonly settings = this.settingsStore.settings;

  public readonly bean = computed(() => this.brew().getBean());
  public readonly beans = computed(() => this.beanNames.view(this.brew()));
  /** Frozen, roaster and age belong to one bean, so several show none. */
  public readonly singleBean = computed(() =>
    this.beans().shares.length === 0 ? this.bean() : undefined,
  );
  /** With several beans: their shares, or the one of the listed bean. */
  protected readonly beanDose = computed((): string => {
    const view = this.beans();
    const own = shareOfBean(view, this.forBean());
    return own
      ? (this.translate.instant('BREW_DOSE_OF_TOTAL', {
          part: this.beanNames.grams(own.grindWeight),
          total: this.beanNames.grams(this.brew().grind_weight),
        }) as string)
      : view.sharesText;
  });
  public readonly preparation = computed(() => this.brew().getPreparation());
  public readonly mill = computed(() => this.brew().getMill());

  /** The room of the graph slide, 0 until it is measured. */
  public readonly informationContainerHeight = signal(0);
  public readonly informationContainerWidth = signal(0);

  protected readonly customRatingRange = computed(() => {
    // #379
    const settings = this.settings();
    return (
      Number(settings.brew_rating) !== 5 ||
      Number(settings.brew_rating_steps) !== 1
    );
  });
  protected readonly cuppedFlavors = computed((): string[] => {
    const flavor = this.brew().cupped_flavor;
    return [
      ...flavor.custom_flavors,
      ...Object.keys(flavor.predefined_flavors).map(
        (key) => this.translate.instant('CUPPING_' + key) as string,
      ),
    ];
  });
  protected readonly importedProvenanceChip = computed(() =>
    buildBrewImportProvenanceChip(this.brew().customInformation?.imported),
  );

  /**
   * The graph takes the height of the card on the first slide, measured
   * again whenever the card changes its size (styles applied, collapsed). The
   * graph slide is lower than that card, so it never changes the size it is
   * measured from.
   */
  private observeGraphRoom(): void {
    afterNextRender(
      () => {
        const container: HTMLElement | undefined =
          this.brewInformationContainer()?.nativeElement;
        if (!container) {
          return;
        }
        const sizes = new ResizeObserver(() => {
          this.informationContainerHeight.set(container.offsetHeight - 50);
          this.informationContainerWidth.set(container.offsetWidth - 50);
        });
        sizes.observe(container);
        this.destroyRef.onDestroy(() => sizes.disconnect());
      },
      { injector: this.injector },
    );
  }
  public ngOnInit() {
    if (this.brew().flow_profile) {
      this.observeGraphRoom();
    }
  }

  public async showBrew() {
    await this.detailBrew();
    this.emitAction(BREW_ACTION.DETAIL);
  }

  public async showBrewGraph() {
    await this.uiGraphHelper.detailBrewGraph(this.brew());
  }

  public openImportedProvenance(event: Event, sourceUrl: string): void {
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.uiHelper.openExternalWebpage(sourceUrl);
  }

  public async showBrewActions(event): Promise<void> {
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const role = await ActionsPopoverComponent.pick(this.modalCtrl, {
      id: 'brew-popover-actions',
      openedBy: event,
      items: this.buildBrewActions(),
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 1,
    });
    if (role !== undefined) {
      await this.internalBrewAction(role as BREW_ACTION);
      this.emitAction(role as BREW_ACTION);
    }
  }

  /** A deleted brew takes its card out of the list while the action is awaited. */
  private emitAction(action: BREW_ACTION): void {
    if (!this.destroyRef.destroyed) {
      this.brewAction.emit([action, this.brew()]);
    }
  }

  private buildBrewActions(): PopoverAction[] {
    const preparation = this.brew().getPreparation();
    const hasFlowProfile =
      !!this.brew().flow_profile && this.brew().flow_profile.length > 0;
    const hasVisualizerId = !!this.brew().customInformation?.visualizer_id;
    const hasCoordinates =
      this.settings().track_brew_coordinates &&
      this.brew().coordinates.latitude !== undefined &&
      this.brew().coordinates.latitude !== null &&
      this.brew().coordinates.latitude !== 0;
    const ratingEnabled = this.uiBrewHelper.fieldVisible(
      this.settings().manage_parameters.rating,
      preparation.manage_parameters.rating,
      preparation.use_custom_parameters,
    );
    const canExportToVisualizer =
      hasFlowProfile &&
      this.settings().visualizer_active &&
      this.settings().visualizer_upload_automatic === false &&
      !!this.settings().visualizer_username &&
      !!this.settings().visualizer_password &&
      !hasVisualizerId;

    return [
      popoverAction({
        role: BREW_ACTION.REPEAT,
        translationKey: 'POPOVER_BREWS_OPTION_REPEAT',
        icon: 'beanconqueror-repeat',
      }),
      popoverAction({
        role: BREW_ACTION.FAST_REPEAT,
        translationKey: 'POPOVER_BREWS_OPTION_FAST_REPEAT',
        icon: 'beanconqueror-fast-repeat',
        visible: this.settings().fast_brew_repeat && !this.brew().isArchived(),
      }),
      popoverAction({
        role: BREW_ACTION.TOGGLE_FAVOURITE,
        translationKey: 'POPOVER_BREWS_OPTION_TOGGLE_FAVOURITE',
        icon: this.brew().favourite ? 'heart' : 'heart-outline',
      }),
      popoverAction({
        role: BREW_ACTION.TOGGLE_BEST_BREW,
        translationKey: 'POPOVER_BEST_BREW',
        icon: this.brew().best_brew ? 'trophy' : 'trophy-outline',
        visible: this.settings().best_brew,
      }),
      popoverAction({
        role: BREW_ACTION.DETAIL,
        translationKey: 'POPOVER_BREWS_OPTION_DETAIL',
        icon: 'beanconqueror-detail',
      }),
      popoverAction({
        role: BREW_ACTION.EDIT,
        translationKey: 'POPOVER_BREWS_OPTION_EDIT',
        icon: 'beanconqueror-edit',
      }),
      popoverAction({
        role: BREW_ACTION.RATING,
        translationKey: 'BREW_DATA_RATING',
        icon: 'beanconqueror-brew-rating-empty',
        visible: ratingEnabled,
      }),
      popoverAction({
        role: BREW_ACTION.CUPPING,
        translationKey: 'POPOVER_BREWS_OPTION_CUPPING',
        icon: 'beanconqueror-cupping',
      }),
      popoverAction({
        role: BREW_ACTION.SHARE,
        translationKey: 'SHARE_CARD.MENU',
        icon: 'share-social-outline',
      }),
      popoverAction({
        role: BREW_ACTION.SHOW_MAP_COORDINATES,
        translationKey: 'POPOVER_BREWS_OPTION_MAP_COORDINATES',
        icon: 'beanconqueror-map',
        visible: hasCoordinates,
      }),
      popoverAction({
        role: BREW_ACTION.PHOTO_GALLERY,
        translationKey: 'POPOVER_BREWS_OPTION_PHOTO_GALLERY',
        icon: 'beanconqueror-photo-gallery',
        visible: this.brew().attachments.length > 0,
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
        role: BREW_ACTION.SHOW_GRAPH,
        translationKey: 'SHOW_GRAPH',
        icon: 'analytics-outline',
        visible: !!this.brew().flow_profile,
      }),
      popoverAction({
        role: BREW_ACTION.DELETE,
        translationKey: 'POPOVER_BREWS_OPTION_DELETE',
        icon: 'beanconqueror-delete',
      }),
    ];
  }

  public async showVisualizerShot() {
    this.uiHelper.openExternalWebpage(
      // Visualizer URL should be in the right format due to checkVisualizerURL method in settings.ts
      this.settings().visualizer_url +
        'shots/' +
        this.brew().customInformation.visualizer_id,
    );
  }
  public async shareToVisualizer() {
    try {
      await this.uiAlert.withLoadingSpinner(() =>
        this.visualizerService.uploadToVisualizer(this.brew()),
      );
    } catch {
      // The service has logged the failure and told the user.
    }
  }

  public async fastRepeatBrew() {
    if (this.uiBrewHelper.canBrewIfNotShowMessage()) {
      this.uiAnalytics.trackEvent(
        BREW_TRACKING.TITLE,
        BREW_TRACKING.ACTIONS.FAST_REPEAT,
      );
      // Without the archived bean it would be another brew; "Repeat" lets the user choose.
      if (this.uiBrewHelper.repeatBeansState(this.brew()) === 'archived') {
        await this.uiAlert.showMessage(
          'BREW_REPEAT_ARCHIVED_BEAN',
          undefined,
          undefined,
          true,
        );
        return;
      }
      const repeatBrew = this.uiBrewHelper.copyBrewToRepeat(this.brew());
      if (!repeatBrew) {
        await this.uiAlert.showMessage(
          'BREW_REPEAT_MISSING_DATA',
          undefined,
          undefined,
          true,
        );
        return;
      }
      const saved = await storedOrReported(this.uiAlert, () =>
        this.brewCommands.repeat(repeatBrew),
      );
      if (!saved) {
        return;
      }

      this.brewTracking.trackBrew(repeatBrew);
      if (
        this.settings().track_caffeine_consumption &&
        repeatBrew.getCaffeinatedAmount() > 0
      ) {
        this.uiHealthKit.trackCaffeineConsumption(
          repeatBrew.getCaffeinatedAmount(),
          new Date(),
        );
      }

      this.uiToast.showInfoToast('TOAST_BREW_REPEATED_SUCCESSFULLY');

      // If fast repeat is used, also recheck if bean package is consumed
      for (const bean of this.brew().getBeans()) {
        await this.uiBrewHelper.checkIfBeanPackageIsConsumedTriggerMessageAndArchive(
          bean,
        );
      }
    }
  }

  public async longPressEditBrew(event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    await this.editBrew();
    this.emitAction(BREW_ACTION.EDIT);
  }
  public async editBrew() {
    await this.uiBrewHelper.editBrew(this.brew());
  }
  public async ratingBrew() {
    await this.uiBrewHelper.rateBrew(this.brew());
  }
  public async repeatBrew() {
    if (this.uiBrewHelper.canBrewIfNotShowMessage()) {
      this.uiAnalytics.trackEvent(
        BREW_TRACKING.TITLE,
        BREW_TRACKING.ACTIONS.REPEAT,
      );
      await this.uiBrewHelper.repeatBrew(this.brew());
    }
  }

  /**
   * The card shows the change with the brew it gets anew once it is saved,
   * as do the other places that show the brew.
   */
  public async toggleFavourite() {
    const favourite = !this.brew().favourite;
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      favourite
        ? BREW_TRACKING.ACTIONS.ADD_FAVOURITE
        : BREW_TRACKING.ACTIONS.REMOVE_FAVOURITE,
    );
    const saved = await storedOrReported(this.uiAlert, () =>
      this.brewCommands.setFavourite(this.brew().config.uuid, favourite),
    );
    if (saved) {
      this.uiToast.showInfoToast(
        favourite
          ? 'TOAST_BREW_FAVOURITE_ADDED'
          : 'TOAST_BREW_FAVOURITE_REMOVED',
      );
    }
  }

  public async toggleBestBrew() {
    await storedOrReported(this.uiAlert, () =>
      this.brewCommands.setBestBrew(
        this.brew().config.uuid,
        !this.brew().best_brew,
      ),
    );
  }

  public async detailBrew() {
    await this.uiBrewHelper.detailBrew(this.brew());
  }

  public async cupBrew() {
    await this.uiBrewHelper.cupBrew(this.brew());
  }

  public async showMapCoordinates() {
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.SHOW_MAP,
    );
    this.uiHelper.openExternalWebpage(this.brew().getCoordinateMapLink());
  }

  public async viewPhotos() {
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.PHOTO_VIEW,
    );
    await this.uiImage.viewPhotos(this.brew());
  }

  private async internalBrewAction(action: BREW_ACTION) {
    switch (action) {
      case BREW_ACTION.REPEAT:
        await this.repeatBrew();
        break;
      case BREW_ACTION.DETAIL:
        await this.detailBrew();
        break;
      case BREW_ACTION.EDIT:
        await this.editBrew();
        break;
      case BREW_ACTION.DELETE:
        await this.deleteBrew();
        break;
      case BREW_ACTION.PHOTO_GALLERY:
        await this.viewPhotos();
        break;
      case BREW_ACTION.CUPPING:
        await this.cupBrew();
        break;
      case BREW_ACTION.SHOW_MAP_COORDINATES:
        await this.showMapCoordinates();
        break;
      case BREW_ACTION.FAST_REPEAT:
        await this.fastRepeatBrew();
        break;
      case BREW_ACTION.TOGGLE_FAVOURITE:
        await this.toggleFavourite();
        break;
      case BREW_ACTION.SHARE:
        await this.share();
        break;
      case BREW_ACTION.VISUALIZER:
        await this.shareToVisualizer();
        break;
      case BREW_ACTION.RATING:
        await this.ratingBrew();
        break;
      case BREW_ACTION.TOGGLE_BEST_BREW:
        await this.toggleBestBrew();
        break;
      case BREW_ACTION.SHOW_VISUALIZER:
        await this.showVisualizerShot();
        break;
      case BREW_ACTION.SHOW_GRAPH:
        await this.showBrewGraph();
        break;
      default:
        break;
    }
  }

  public async share() {
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.SHARE,
    );
    await BrewShareComponent.open(this.modalCtrl, this.brew());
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

    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.DELETE,
    );
    const deletion = await this.deleteCommands.deleteBrew(
      this.brew().config.uuid,
    );
    if (deletion === 'deleted') {
      this.uiToast.showInfoToast('TOAST_BREW_DELETED_SUCCESSFULLY');
    } else if (deletion === 'failed') {
      // After 'reported' the user has been told already.
      await this.uiAlert.showMessage('ERROR_OCCURED', 'CARE', undefined, true);
    }
  }

  protected readonly BREW_FUNCTION_PIPE_ENUM = BREW_FUNCTION_PIPE_ENUM;
  protected readonly BEAN_FUNCTION_PIPE_ENUM = BEAN_FUNCTION_PIPE_ENUM;
  protected readonly PREPARATION_FUNCTION_PIPE_ENUM =
    PREPARATION_FUNCTION_PIPE_ENUM;
  protected readonly BREW_DISPLAY_IMAGE_TYPE = BREW_DISPLAY_IMAGE_TYPE;
}
