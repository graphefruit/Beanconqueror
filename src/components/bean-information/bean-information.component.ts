import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';

import {
  IonBadge,
  IonCard,
  IonCardContent,
  IonCol,
  IonGrid,
  IonIcon,
  IonLabel,
  IonRow,
  IonText,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  flameOutline,
  heart,
  moon,
  pricetagOutline,
  qrCodeOutline,
  shareSocialOutline,
  snowOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { NgxStarsComponent, NgxStarsModule } from 'ngx-stars';

import { Bean } from '../../classes/bean/bean';
import BEAN_TRACKING from '../../data/tracking/beanTracking';
import { LongPressDirective } from '../../directive/long-press.directive';
import { StarsNameDirective } from '../../directive/stars-name.directive';
import { BEAN_FREEZING_STORAGE_ENUM } from '../../enums/beans/beanFreezingStorage';
import { ROASTS_ENUM } from '../../enums/beans/roasts';
import { IBean } from '../../interfaces/bean/iBean';
import { BeanFieldVisiblePipe } from '../../pipes/bean/beanFieldVisible';
import { FormatDatePipe } from '../../pipes/formatDate';
import { PluralKeyPipe } from '../../pipes/plural-key';
import { ToFixedPipe } from '../../pipes/toFixed';
import { CurrencyService } from '../../services/currencyService/currency.service';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBeanHelper } from '../../services/uiBeanHelper';
import { UIHelper } from '../../services/uiHelper';
import { UIImage } from '../../services/uiImage';
import {
  hasFrozenInformation,
  hasPhotos,
  isFrozen,
  isScannedBean,
  isSelfRoasted,
  roastShownAs,
  shownAgeInDays,
  showsCostPerKg,
} from '../../stores/beans/bean-rules';
import { BeanUsageStore, NO_USAGE } from '../../stores/beans/bean-usage.store';
import { BeanStore, toLegacyBean } from '../../stores/beans/bean.store';
import { AppClock } from '../../stores/core/app-clock';
import { DeepReadonly } from '../../stores/core/read-only';
import { ratingAsStars } from '../../stores/settings/settings-view-rules';
import { SettingsStore } from '../../stores/settings/settings.store';
import { AsyncImageComponent } from '../async-image/async-image.component';

@Component({
  selector: 'bean-information',
  templateUrl: './bean-information.component.html',
  styleUrls: [
    './bean-information.component.scss',
    '../../theme/variables.scss',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LongPressDirective,
    NgxStarsModule,
    StarsNameDirective,
    AsyncImageComponent,
    DecimalPipe,
    PluralKeyPipe,
    TranslatePipe,
    FormatDatePipe,
    ToFixedPipe,
    BeanFieldVisiblePipe,
    IonCard,
    IonCardContent,
    IonGrid,
    IonRow,
    IonCol,
    IonIcon,
    IonBadge,
    IonLabel,
    IonText,
  ],
})
export class BeanInformationComponent {
  readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiImage = inject(UIImage);
  readonly uiHelper = inject(UIHelper);
  private readonly translate = inject(TranslateService);
  private readonly clock = inject(AppClock);
  private readonly currencyService = inject(CurrencyService);
  private readonly beanStore = inject(BeanStore);
  private readonly beanUsageStore = inject(BeanUsageStore);
  protected readonly settings = inject(SettingsStore).settings;

  /**
   * The bean to show; legacy hosts hand in a `Bean`. Shown is the stored
   * state of the bean with this uuid, or this bean if it is not stored.
   */
  public readonly bean = input.required<DeepReadonly<IBean>>();
  public readonly disabled = input(false);
  public readonly collapsed = input(false);
  protected readonly customRating = computed(() => {
    const settings = this.settings();
    return !ratingAsStars(settings.bean_rating, settings.bean_rating_steps);
  });
  private readonly beanStars = viewChild('beanStars', {
    read: NgxStarsComponent,
  });
  private readonly beanRating = viewChild('beanRating', {
    read: NgxStarsComponent,
  });

  public beanFreezingStorageTypeEnum = BEAN_FREEZING_STORAGE_ENUM;
  public roast_enum = ROASTS_ENUM;
  protected readonly currencySymbol: string =
    this.currencyService.getActualCurrencySymbol();

  protected readonly shown = computed(
    () => this.beanStore.byUuid().get(this.bean().config.uuid) ?? this.bean(),
  );
  protected readonly usage = computed(
    () => this.beanUsageStore.usage().get(this.shown().config.uuid) ?? NO_USAGE,
  );
  protected readonly frozen = computed(() => isFrozen(this.shown()));
  protected readonly frozenInformation = computed(() =>
    hasFrozenInformation(this.shown()),
  );
  protected readonly selfRoasted = computed(() => isSelfRoasted(this.shown()));
  protected readonly scanned = computed(() => isScannedBean(this.shown()));
  protected readonly photos = computed(() => hasPhotos(this.shown()));
  protected readonly ageInDays = computed(() =>
    shownAgeInDays(this.shown(), this.clock.today(), this.usage().lastBrewAt),
  );
  protected readonly roastingTypeUnknown = computed(
    () => (this.shown().bean_roasting_type as string) === 'UNKNOWN',
  );
  protected readonly roast = computed(() => roastShownAs(this.shown()));
  protected readonly flavors = computed((): string[] => {
    const flavor = this.shown().cupped_flavor;
    return [
      ...flavor.custom_flavors,
      ...Object.keys(flavor.predefined_flavors).map(
        (key) => this.translate.instant('CUPPING_' + key) as string,
      ),
    ];
  });
  /** Undefined when the card shows no price per kilogram. */
  protected readonly costPerKg = computed(() => {
    const bean = this.shown();
    if (!showsCostPerKg(bean)) {
      return undefined;
    }
    return this.uiHelper.toFixedIfNecessary(
      (bean.cost / bean.weight) * 1000,
      2,
    );
  });

  /**
   * The bean the actions work on: a copy of the shown bean that the legacy
   * dialogs and the bean storage may change, taken when an action starts.
   */
  private actionBean: Bean;

  constructor() {
    addIcons({
      moon,
      snowOutline,
      flameOutline,
      qrCodeOutline,
      shareSocialOutline,
      heart,
      pricetagOutline,
    });
    // The stars take their input only when they are created.
    effect(() => {
      const bean = this.shown();
      this.beanStars()?.setRating(bean.roast_range);
      this.beanRating()?.setRating(bean.rating);
    });
  }

  private startAction(): void {
    this.actionBean = toLegacyBean(this.shown());
  }

  public async showBean() {
    this.startAction();
    await this.detailBean();
  }

  public async showPhoto(event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.startAction();
    await this.viewPhotos();
  }

  public async longPressEditBean(event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (this.disabled()) {
      return;
    }
    this.startAction();
    await this.uiBeanHelper.editBean(this.actionBean);
  }

  private async detailBean() {
    await this.uiBeanHelper.detailBean(this.actionBean);
  }

  private async viewPhotos() {
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.PHOTO_VIEW,
    );
    await this.uiImage.viewPhotos(this.actionBean);
  }
}
