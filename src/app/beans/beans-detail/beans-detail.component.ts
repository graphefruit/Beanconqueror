import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import {
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronForwardOutline,
  documentTextOutline,
  imagesOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { closeWhenGone } from '../../../classes/angular/close-when-gone';
import { PhotoViewComponent } from '../../../components/photo-view/photo-view.component';
import {
  CardHeartComponent,
  CardRating,
  CardRatingComponent,
} from '../../../components/ui/card-marks/card-marks.component';
import { CardValuesComponent } from '../../../components/ui/card-values/card-values.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { DetailBarComponent } from '../../../components/ui/detail/detail-bar.component';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import {
  DetailHeadComponent,
  DetailHeadPart,
} from '../../../components/ui/detail/detail-head.component';
import { SaveLineComponent } from '../../../components/ui/save-line/save-line.component';
import { addShareIcon, SHARE_ICON } from '../../../components/ui/share-icon';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { BEAN_ACTION } from '../../../enums/beans/beanAction';
import { IBean } from '../../../interfaces/bean/iBean';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIHelper } from '../../../services/uiHelper';
import {
  BeanRole,
  detailKeys,
  ShowBean,
} from '../../../stores/beans/bean-action-rules';
import {
  beanBrewsLeft,
  beanRemaining,
  signOf,
  withStates,
} from '../../../stores/beans/bean-card-rules';
import {
  BEAN_DETAIL_ICONS,
  beanDetailHead,
} from '../../../stores/beans/bean-detail-rules';
import { isFrozen, storedTime } from '../../../stores/beans/bean-rules';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { BeanStore, toLegacyBean } from '../../../stores/beans/bean.store';
import { PackGroupStore } from '../../../stores/beans/pack-group.store';
import { AppClock } from '../../../stores/core/app-clock';
import { numberText, positiveDecimal } from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  dateFormatsOf,
  dayText,
  settingsDay,
} from '../../../stores/core/value-text';
import { RoastingMachineStore } from '../../../stores/roasting-machines/roasting-machine.store';
import { RoastIndexStore } from '../../../stores/roasts/roast-index.store';
import { portionNumbers } from '../../../stores/roasts/roast-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { beanRating, beanRestLine } from '../bean-card/bean-card-texts';
import { BeanRestComponent } from '../bean-card/bean-rest.component';
import { BeanMenu } from '../bean-menu';
import { BeanDetailValues, partText } from './bean-detail-values';

/**
 * The details of a bean, over the list it was opened from: the head as the
 * card of the bean (photo, name, facts and roaster, rating, heart) with the
 * rest of the bag, then its values in topical groups (`beanDetailGroups`):
 * freshness, roast, the roast log of a bean the user roasted, tasting, origin (a
 * line per variety of a blend), purchase, note and photos; at the
 * end its brews, which open their list, and sharing it as a picture. A tap
 * on the photo opens the gallery. The bar edits and opens the sheet "More
 * actions"; the foot brews, thaws or takes an archived bean back, with
 * buying again or brewing beside it (`detailKeys`). It follows the stored bean and closes once the bean
 * leaves its list or is deleted. On a wide screen it stands beside the list instead (`inPane`).
 */
@Component({
  selector: 'app-beans-detail',
  templateUrl: './beans-detail.component.html',
  styleUrls: ['./beans-detail.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.in-pane]': 'inPane()' },
  imports: [
    TranslatePipe,
    PhotoViewComponent,
    BeanRestComponent,
    CardValuesComponent,
    CardRatingComponent,
    CardHeartComponent,
    DetailBarComponent,
    DetailGroupComponent,
    DetailHeadComponent,
    SaveLineComponent,
    ThumbComponent,
    IonHeader,
    IonContent,
    IonFooter,
    IonIcon,
  ],
})
export class BeansDetailComponent {
  private readonly modalController = inject(ModalController);
  private readonly translate = inject(TranslateService);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly beanStore = inject(BeanStore);
  private readonly roastingMachines = inject(RoastingMachineStore).entries;
  private readonly roastIndex = inject(RoastIndexStore).index;
  private readonly menu = inject(BeanMenu);
  private readonly destroyRef = inject(DestroyRef);
  private readonly today = inject(AppClock).today;

  public static readonly COMPONENT_ID: string = 'bean-detail';

  /**
   * The bean to show; legacy callers hand in a `Bean`. Shown is the stored
   * state of the bean with this uuid, or this bean if it is not stored.
   */
  public readonly bean = input.required<DeepReadonly<IBean>>();

  /** In the right column beside the list, which carries out `acted` and opens the sheet of "…". */
  public readonly inPane = input(false, { transform: booleanAttribute });
  /** Id of the name, by which the column is named. */
  public readonly titleId = input<string | null>(null);
  /** Beside the list: the sheet of "…" is open. */
  public readonly sheetOpen = input(false);
  public readonly acted = output<BeanRole>();
  /** Shows a bean in the list the details lie over, if there is one. */
  public readonly showInList = input<ShowBean | undefined>(undefined);
  /** Called once what closed the details was taken back. */
  public readonly undoneInList = input<(() => void) | undefined>(undefined);
  public readonly moreAsked = output<void>();

  /** Opened from the page of all its bags: the way there closes these details. */
  public readonly fromPacks = input(false);
  public readonly modalId = input(BeansDetailComponent.COMPONENT_ID);

  private readonly packGroups = inject(PackGroupStore);
  private readonly settingsStore = inject(SettingsStore);
  protected readonly menuOpen = signal(false);
  protected readonly large = largeTextOfApp();

  protected readonly shown = computed(
    () => this.beanStore.byUuid().get(this.bean().config.uuid) ?? this.bean(),
  );
  protected readonly isFavourite = computed(() =>
    this.packGroups.isFavourite(this.shown()),
  );
  private readonly usageStore = inject(BeanUsageStore);
  private readonly t = appText();
  private readonly language = appLanguage();
  // Each a part of the settings, so a change elsewhere writes nothing anew.
  private readonly ratingMax = computed(
    () => this.settingsStore.settings().bean_rating,
  );
  private readonly ratingSteps = computed(
    () => this.settingsStore.settings().bean_rating_steps,
  );
  private readonly parameters = computed(
    () => this.settingsStore.settings().bean_manage_parameters,
  );
  private readonly freezing = computed(
    () => this.settingsStore.settings().freeze_coffee_beans === true,
  );
  private readonly dateFormat = computed(
    () => this.settingsStore.settings().date_format,
  );
  private readonly usage = computed(
    () => this.usageStore.usage().get(this.shown().config.uuid) ?? NO_USAGE,
  );

  /** The photo view takes a legacy bean. */
  protected readonly photoBean = computed(() => toLegacyBean(this.shown()));
  protected readonly photo = computed(() =>
    this.head().photo ? this.shown().attachments[0] : undefined,
  );
  private readonly head = computed(() => {
    const bean = this.shown();
    // Its place among the portions of its bag, as its card in the list counts it.
    const portion = bean.frozenGroupId
      ? portionNumbers([...this.beanStore.byUuid().values()]).get(
          bean.config.uuid,
        )
      : undefined;
    return beanDetailHead(bean, portion);
  });
  protected readonly frozen = computed(() => isFrozen(this.shown()));
  /** The degree of roast, which colours the tile without a photo. */
  protected readonly degree = computed(
    () => positiveDecimal(this.shown().roast_range) || 0,
  );
  /** "View photos, 2 photos of Kiambu AA". */
  protected readonly photosSaid = computed(() => {
    const bean = this.shown();
    const count = bean.attachments?.length ?? 0;
    return this.t(
      pluralKey('BEAN_DETAIL_PHOTOS_SCREEN_READER', count, this.language()),
      { count, beanName: bean.name },
    );
  });
  /** "Archived", frozen or thawed, the roaster and the roast category. */
  protected readonly lines = computed((): DetailHeadPart[][] => {
    const parts = withStates(this.shown(), this.head().parts).map((part) => ({
      text: partText(part, this.t),
      sign: signOf(part),
    }));
    return parts.length > 0 ? [parts] : [];
  });
  /** The rating in the head, as its card shows it, where it is switched on and given. */
  protected readonly rating = computed((): CardRating | undefined => {
    const rating = this.parameters().rating
      ? beanRating(
          this.shown().rating,
          { max: this.ratingMax(), steps: this.ratingSteps() },
          this.language(),
          this.t,
        )
      : undefined;
    return rating && { label: this.t('BREW_DATA_RATING'), ...rating };
  });
  /** The rest of the bag below the head, as its card shows it. */
  protected readonly rest = computed(() => {
    const bean = this.shown();
    if (!this.parameters().weight) {
      return undefined;
    }
    const remaining = beanRemaining(bean, this.usage());
    const line = beanRestLine({
      weight: bean.weight,
      remaining,
      compact: false,
      // A frozen bean says since when instead.
      brewsLeft: this.frozen()
        ? undefined
        : beanBrewsLeft(remaining.grams, this.usage()),
      frozen: this.frozen(),
      language: this.language(),
      t: this.t,
    });
    const since = this.frozenSince();
    return since ? { ...line, side: since.shown } : line;
  });
  /** "gefroren seit 20. Aug." beside the rest of a frozen bean. */
  protected readonly frozenSince = computed(() => {
    const at = storedTime(this.shown().frozenDate);
    if (!this.frozen() || at === undefined) {
      return undefined;
    }
    this.language();
    const date = dayText(
      at / 1000,
      dateFormatsOf(this.t),
      moment(this.today()),
    );
    return {
      shown: this.t('BEAN_PACK_FROZEN_SINCE', { date: date.shown }),
      said: this.t('BEAN_DETAIL_FROZEN_SINCE_SCREEN_READER', {
        frozenOn: date.spoken,
      }),
    };
  });

  protected readonly icons = BEAN_DETAIL_ICONS;
  protected readonly values = new BeanDetailValues(
    () => this.shown(),
    (bean) => this.uiBeanHelper.cupBean(toLegacyBean(bean)),
  );

  /** "All bags · 5" of a coffee bought several times; the archived ones count where they show. */
  protected readonly bags = computed(() => {
    const groups = this.packGroups.groups();
    const group = this.packGroups.groupOf().get(this.shown().config.uuid);
    const archive = this.settingsStore.settings().show_archived_beans === true;
    const count = (groups.get(group) ?? []).filter(
      (bag) => archive || bag.some((bean) => !bean.finished),
    ).length;
    return count > 1
      ? {
          count: numberText(count, this.language(), { max: 0 }),
          said: this.t('BEAN_PACKS_ALL_SCREEN_READER', { bagCount: count }),
        }
      : undefined;
  });

  /** "Brews of this bean · 12 · last 13.12.2026", none without brews. */
  protected readonly brews = computed(() => {
    const usage = this.usage();
    if (usage.brews <= 0) {
      return undefined;
    }
    const count = numberText(usage.brews, this.language(), { max: 0 });
    const last =
      usage.lastBrewAt === undefined
        ? ''
        : this.t('BEAN_DETAIL_LAST_BREW', {
            date: settingsDay(usage.lastBrewAt, this.dateFormat()),
          });
    return {
      count,
      last,
      said: [this.t('BEAN_DETAIL_BREWS'), count, last]
        .filter((part) => !!part)
        .join(', '),
    };
  });

  /** The keys at the foot; of the one beside the main action only buying again has a sign. */
  protected readonly keys = computed(() => {
    const keys = detailKeys(this.shown(), this.freezing());
    const icon =
      keys.beside?.role === BEAN_ACTION.REPEAT ? keys.beside.icon : undefined;
    return { ...keys, icon };
  });
  protected readonly shareIcon = SHARE_ICON;
  protected readonly actions = BEAN_ACTION;

  public constructor() {
    addShareIcon();
    addIcons({
      chevronForwardOutline,
      documentTextOutline,
      imagesOutline,
    });
    closeWhenGone(
      () => this.beanStore.byUuid().has(this.bean().config.uuid),
      // Beside the list another bean follows.
      () => this.inPane() || this.dismiss(),
    );
  }

  public ionViewDidEnter() {
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.DETAIL,
    );
  }

  public async edit() {
    if (this.inPane()) {
      this.acted.emit(BEAN_ACTION.EDIT);
      return;
    }
    await this.uiBeanHelper.editBean(toLegacyBean(this.shown()));
  }

  /** The sheet of "…", without details and editing. */
  protected async more(): Promise<void> {
    if (this.inPane()) {
      this.moreAsked.emit();
      return;
    }
    this.menuOpen.set(true);
    const role = await this.menu.pick(this.shown(), { inDetail: true });
    this.menuOpen.set(false);
    await this.menu.run(
      this.shown(),
      role,
      () => this.dismiss(),
      this.show,
      this.undone,
    );
  }

  /** A key at the foot or a row at the end. */
  protected async run(role: BeanRole): Promise<void> {
    if (role === 'PACKS' && this.fromPacks()) {
      this.dismiss();
      return;
    }
    if (this.inPane()) {
      this.acted.emit(role);
      return;
    }
    await this.menu.run(
      this.shown(),
      role,
      () => this.dismiss(),
      this.show,
      this.undone,
    );
  }

  /** The gallery from the picture in the head, which takes the focus back. */
  protected async showPhotos({ currentTarget }: Event): Promise<void> {
    await this.menu.run(this.shown(), BEAN_ACTION.PHOTO_GALLERY);
    // WebKit does not focus a tapped button, so there is nothing to give it back to.
    (currentTarget as HTMLElement).focus();
  }

  protected async toggleFavourite(): Promise<void> {
    await this.menu.run(this.shown(), BEAN_ACTION.TOGGLE_FAVOURITE);
  }

  /** The list takes the focus back; not while the details still lie over it. */
  private readonly undone = (): void => {
    if (this.destroyRef.destroyed) {
      this.undoneInList()?.();
    }
  };

  /** A bag just bought is shown in the list; the details of the one before close. */
  private readonly show: ShowBean = (uuid, isBought) => {
    if (!isBought) {
      return undefined;
    }
    this.dismiss();
    return this.showInList()?.(uuid, true);
  };

  public dismiss(): void {
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      this.modalId(),
    );
  }
}
