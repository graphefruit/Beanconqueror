import { NgClass, NgTemplateOutlet } from '@angular/common';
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

import { VesselTextPipe } from '../../app/vessel/vessel-text.pipe';
import { Brew } from '../../classes/brew/brew';
import { ChipButtonDirective } from '../../directive/chip-button.directive';
import { LongPressDirective } from '../../directive/long-press.directive';
import { StarsNameDirective } from '../../directive/stars-name.directive';
import { BEAN_FUNCTION_PIPE_ENUM } from '../../enums/beans/beanFunctionPipe';
import { BREW_ACTION } from '../../enums/brews/brewAction';
import { BREW_DISPLAY_IMAGE_TYPE } from '../../enums/brews/brewDisplayImageType';
import { BREW_FUNCTION_PIPE_ENUM } from '../../enums/brews/brewFunctionPipe';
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
import { brewActions } from '../../stores/brews/brew-action-rules';
import { BrewActionRunner } from '../../stores/brews/brew-action-runner';
import { shareOfBean } from '../../stores/brews/brew-bean-names';
import { brewFieldVisible } from '../../stores/brews/brew-visibility-rules';
import { ratingAsStars } from '../../stores/settings/settings-view-rules';
import { SettingsStore } from '../../stores/settings/settings.store';
import {
  ActionsPopoverComponent,
  popoverAction,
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
    VesselTextPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class BrewInformationComponent implements OnInit {
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly settingsStore = inject(SettingsStore);
  private readonly runner = inject(BrewActionRunner);
  private readonly modalCtrl = inject(ModalController);
  private readonly translate = inject(TranslateService);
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
  /** The units of water and beverage as symbols, also for 'gr' stored by old brews. */
  public readonly units = computed(() => ({
    water: this.brew().getBrewQuantityTypeName(),
    beverage: this.brew().getBrewBeverageQuantityTypeName(),
  }));
  public readonly mill = computed(() => this.brew().getMill());

  /** The room of the graph slide, 0 until it is measured. */
  public readonly informationContainerHeight = signal(0);
  public readonly informationContainerWidth = signal(0);

  protected readonly customRatingRange = computed(() => {
    const settings = this.settings();
    return !ratingAsStars(settings.brew_rating, settings.brew_rating_steps);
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
    await this.runner.run(BREW_ACTION.DETAIL, this.brew());
    this.emitAction(BREW_ACTION.DETAIL);
  }

  public openImportedProvenance(event: Event, sourceUrl: string): void {
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.runner.openLink(sourceUrl);
  }

  public async showBrewActions(event: Event): Promise<void> {
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.runner.trackMenu();
    const brew = this.brew();
    const preparation = brew.getPreparation();
    const role = (await ActionsPopoverComponent.pick(this.modalCtrl, {
      id: 'brew-popover-actions',
      openedBy: event,
      items: brewActions(brew, {
        settings: this.settings(),
        ratingVisible: brewFieldVisible(
          this.settings().manage_parameters.rating,
          preparation.manage_parameters.rating,
          preparation.use_custom_parameters,
        ),
        archived: brew.isArchived(),
      }).map((entry) => popoverAction(entry)),
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 1,
    })) as BREW_ACTION | undefined;
    if (role === undefined) {
      return;
    }
    await this.runner.run(role, brew);
    if (role === BREW_ACTION.SHARE) {
      await BrewShareComponent.open(this.modalCtrl, brew);
    }
    this.emitAction(role);
  }

  /** A deleted brew takes its card out of the list while the action is awaited. */
  private emitAction(action: BREW_ACTION): void {
    if (!this.destroyRef.destroyed) {
      this.brewAction.emit([action, this.brew()]);
    }
  }

  public async longPressEditBrew(event: Event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    await this.runner.run(BREW_ACTION.EDIT, this.brew());
    this.emitAction(BREW_ACTION.EDIT);
  }

  protected readonly BREW_FUNCTION_PIPE_ENUM = BREW_FUNCTION_PIPE_ENUM;
  protected readonly BEAN_FUNCTION_PIPE_ENUM = BEAN_FUNCTION_PIPE_ENUM;
  protected readonly PREPARATION_FUNCTION_PIPE_ENUM =
    PREPARATION_FUNCTION_PIPE_ENUM;
  protected readonly BREW_DISPLAY_IMAGE_TYPE = BREW_DISPLAY_IMAGE_TYPE;
}
