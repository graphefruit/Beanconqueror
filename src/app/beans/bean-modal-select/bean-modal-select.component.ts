import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  Signal,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCheckbox,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonRadio,
  IonRadioGroup,
  IonRow,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  IonThumbnail,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { filterOutline, swapVerticalOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import _ from 'lodash';

import { Bean } from '../../../classes/bean/bean';
import { Settings } from '../../../classes/settings/settings';
import { AsyncImageComponent } from '../../../components/async-image/async-image.component';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { CardSignComponent } from '../../../components/ui/card-marks/card-marks.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { BEAN_FREEZING_STORAGE_ENUM } from '../../../enums/beans/beanFreezingStorage';
import { BEAN_FUNCTION_PIPE_ENUM } from '../../../enums/beans/beanFunctionPipe';
import { BEAN_ROASTING_TYPE_ENUM } from '../../../enums/beans/beanRoastingType';
import { BEAN_SORT_AFTER } from '../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../enums/beans/beanSortOrder';
import { IBeanPageFilter } from '../../../interfaces/bean/iBeanPageFilter';
import { IBeanPageSort } from '../../../interfaces/bean/iBeanPageSort';
import { BeanFunction } from '../../../pipes/bean/beanFunction';
import { FormatDatePipe } from '../../../pipes/formatDate';
import { PluralKeyPipe } from '../../../pipes/plural-key';
import { BeanSortFilterHelperService } from '../../../services/beanSortFilterHelper/bean-sort-filter-helper.service';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import {
  beanFilterCount,
  beansByName,
  BeanSegment,
  countBySegment,
  perSegment,
  START_STATES,
} from '../../../stores/beans/bean-list-rules';
import { shownAgeInDays } from '../../../stores/beans/bean-rules';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import {
  BeanStore,
  readOnlyLegacyBean,
} from '../../../stores/beans/bean.store';
import { AppClock } from '../../../stores/core/app-clock';
import { filterSaid } from '../../../stores/core/filter-said';

/** A bean of the chooser with what its row shows beside the bean. */
export interface BeanChoice {
  readonly bean: Bean;
  readonly usedGrams: number;
  readonly roastKnown: boolean;
  /** In days; worked out only for the rows near the screen. */
  readonly age: Signal<number>;
}

/** The keys of a segment in the stored sort and filter of the chooser. */
const SETTINGS_KEY = {
  open: 'OPEN',
  archive: 'ARCHIVED',
  frozen: 'FROZEN',
} as const;

@Component({
  selector: 'bean-modal-select',
  templateUrl: './bean-modal-select.component.html',
  styleUrls: ['./bean-modal-select.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    NgTemplateOutlet,
    VirtualListComponent,
    VirtualRowDirective,
    AsyncImageComponent,
    CardSignComponent,
    DecimalPipe,
    PluralKeyPipe,
    TranslatePipe,
    FormatDatePipe,
    BeanFunction,
    IonHeader,
    IonContent,
    IonButton,
    IonIcon,
    HeaderComponent,
    HeaderDismissButtonComponent,
    HeaderButtonComponent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonRadioGroup,
    IonItem,
    IonCheckbox,
    IonRadio,
    IonFooter,
    IonRow,
    IonCol,
    IonThumbnail,
    IonSearchbar,
    SearchbarNameDirective,
  ],
})
export class BeanModalSelectComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly beanStore = inject(BeanStore);
  private readonly beanUsageStore = inject(BeanUsageStore);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly beanSortFilterHelper = inject(BeanSortFilterHelperService);
  private readonly today = inject(AppClock).today;

  public static COMPONENT_ID = 'bean-modal-select';

  /**
   * Lets the user choose one open bean, apart from `excluded`; undefined when
   * the chooser is closed without one.
   */
  public static async chooseOne(
    modalController: ModalController,
    selected: readonly string[],
    excluded: readonly string[],
  ): Promise<string | undefined> {
    const modal = await modalController.create({
      component: BeanModalSelectComponent,
      componentProps: {
        multiple: false,
        selectedValues: selected,
        showFinished: false,
        excluded,
      },
      id: BeanModalSelectComponent.COMPONENT_ID,
      showBackdrop: true,
    });
    await modal.present();
    // Once closed, so that the focus the modal gives back can be moved on.
    const { data } = await modal.onDidDismiss<{
      selected_values?: string[];
    }>();
    return data?.selected_values?.[0];
  }

  public readonly multiple = input(false);
  public readonly showFinished = input(false);
  public readonly selectedValues = input<readonly string[]>([]);
  /** Beans not offered, such as the others of a brew with several beans. */
  public readonly excluded = input<readonly string[]>([]);

  public readonly settings: Settings = this.uiSettingsStorage.getSettings();

  public readonly segment = signal<BeanSegment>('open');
  /** The text in the search field, of the segment shown. */
  public readonly uiSearchText = signal('');
  public readonly radioSelection = signal<string | undefined>(undefined);
  public multipleSelection: Record<string, boolean> = {};

  private readonly searchText = perSegment(() => signal(''));
  private readonly sort = {
    open: signal<IBeanPageSort>(this.settings.bean_sort_selection.OPEN),
    archive: signal<IBeanPageSort>(this.settings.bean_sort_selection.ARCHIVED),
    frozen: signal<IBeanPageSort>(this.settings.bean_sort_selection.FROZEN),
  };
  private readonly filter = {
    open: signal<IBeanPageFilter>(this.settings.bean_filter_selection.OPEN),
    archive: signal<IBeanPageFilter>(
      this.settings.bean_filter_selection.ARCHIVED,
    ),
    frozen: signal<IBeanPageFilter>(this.settings.bean_filter_selection.FROZEN),
  };

  private readonly t = appText();
  private readonly language = appLanguage();

  /** All beans by name, for the sort helper and the counts. */
  private readonly beans = computed(() =>
    beansByName(this.beanStore.entries()).map(readOnlyLegacyBean),
  );

  public readonly beanCount = computed(() => countBySegment(this.beans()));

  /** The rows of each segment after search, filter and sort. */
  private readonly rows: Record<BeanSegment, Signal<BeanChoice[]>> = {
    open: this.rowsOf('open'),
    archive: this.rowsOf('archive'),
    frozen: this.rowsOf('frozen'),
  };

  /** The rows of the segment shown. */
  public readonly shownRows = computed(() => this.rows[this.segment()]());

  public readonly rowKey = (row: BeanChoice): string => row.bean.config.uuid;

  public readonly isSortActive = computed(() => {
    const sort = this.sort[this.segment()]();
    return (
      sort.sort_order !== BEAN_SORT_ORDER.UNKOWN &&
      sort.sort_after !== BEAN_SORT_AFTER.UNKOWN
    );
  });

  public readonly isFilterActive = computed(
    () =>
      !_.isEqual(
        this.settings.GET_BEAN_FILTER(),
        this.filter[this.segment()](),
      ),
  );

  /**
   * The filters set, shown on the button. At least one while the filter is active: a stored
   * filter can differ from the start without narrowing by a value.
   */
  protected readonly filterCount = computed(() =>
    this.isFilterActive()
      ? Math.max(
          1,
          beanFilterCount(
            this.filter[this.segment()](),
            this.settings.GET_BEAN_FILTER(),
            START_STATES,
          ),
        )
      : 0,
  );
  protected readonly filterSay = computed(() =>
    filterSaid(
      this.t('A11Y.FILTER_BEANS'),
      this.filterCount(),
      this.language(),
      this.t,
    ),
  );

  private readonly content = viewChild.required(IonContent);
  private readonly list =
    viewChild<VirtualListComponent<BeanChoice>>(VirtualListComponent);

  public readonly beanFreezingStorageTypeEnum = BEAN_FREEZING_STORAGE_ENUM;
  public readonly beanRoastingTypeEnum = BEAN_ROASTING_TYPE_ENUM;
  protected readonly BEAN_FUNCTION_PIPE_ENUM = BEAN_FUNCTION_PIPE_ENUM;

  constructor() {
    const count = this.beanCount();
    if (
      count.open <= 0 &&
      this.settings.freeze_coffee_beans &&
      count.frozen > 0
    ) {
      this.segment.set('frozen');
    }
    addIcons({ filterOutline, swapVerticalOutline });
  }

  private rowsOf(segment: BeanSegment): Signal<BeanChoice[]> {
    return computed(() => {
      const usage = this.beanUsageStore.usage();
      const excluded = new Set(this.excluded());
      return this.beanSortFilterHelper
        .initializeBeansView(
          segment,
          this.beans(),
          this.searchText[segment]().toLowerCase(),
          this.sort[segment](),
          this.filter[segment](),
          this.settings.bean_rating,
        )
        .filter((bean: Bean) => !excluded.has(bean.config.uuid))
        .map((bean: Bean) => {
          const { grams, lastBrewAt } = usage.get(bean.config.uuid) ?? NO_USAGE;
          return {
            bean,
            usedGrams: grams,
            roastKnown:
              bean.bean_roasting_type !==
              ('UNKNOWN' as BEAN_ROASTING_TYPE_ENUM),
            age: computed(() => shownAgeInDays(bean, this.today(), lastBrewAt)),
          };
        });
    });
  }

  // Preselect here, not on enter: a bean tapped while the modal slides in keeps its choice.
  public ngOnInit() {
    const selected = this.selectedValues();
    if (this.multiple()) {
      for (const bean of this.beans()) {
        this.multipleSelection[bean.config.uuid] = selected.includes(
          bean.config.uuid,
        );
      }
    } else if (selected.length > 0) {
      this.radioSelection.set(selected[0]);
    }
  }

  public async add() {
    await this.uiBeanHelper.addBean();
  }

  public segmentChanged() {
    this.uiSearchText.set(this.searchText[this.segment()]());
    void this.content().scrollToTop();
  }

  public research() {
    this.searchText[this.segment()].set(this.uiSearchText());
    this.list()?.scrollToTop();
  }

  public async choose(): Promise<void> {
    const chosenKeys: string[] = this.multiple()
      ? Object.keys(this.multipleSelection).filter(
          (key) => this.multipleSelection[key] === true,
        )
      : [this.radioSelection()];
    const beans = this.beanStore.byUuid();
    // Without a chosen bean this throws and the chooser stays open, as before.
    const selected_text = chosenKeys
      .map((key) => beans.get(key).name)
      .join(', ');
    await this.modalController.dismiss(
      {
        selected_values: chosenKeys,
        selected_text: selected_text,
      },
      undefined,
      BeanModalSelectComponent.COMPONENT_ID,
    );
  }

  public async dismiss(): Promise<void> {
    await this.modalController.dismiss(
      undefined,
      undefined,
      BeanModalSelectComponent.COMPONENT_ID,
    );
  }

  public async showSort() {
    const segment = this.segment();
    const newSort = await this.beanSortFilterHelper.showSort(
      this.sort[segment](),
    );
    if (newSort) {
      this.sort[segment].set(newSort);
      await this.saveSortAndFilter();
    }
  }

  public async showFilter() {
    const segment = this.segment();
    const newFilter = await this.beanSortFilterHelper.showFilter(
      this.filter[segment](),
      segment,
    );
    if (newFilter) {
      this.filter[segment].set(newFilter);
      await this.saveSortAndFilter();
    }
  }

  private async saveSortAndFilter() {
    const settings: Settings = this.uiSettingsStorage.getSettings();
    for (const segment of ['open', 'archive', 'frozen'] as const) {
      settings.bean_sort_selection[SETTINGS_KEY[segment]] =
        this.sort[segment]();
      settings.bean_filter_selection[SETTINGS_KEY[segment]] =
        this.filter[segment]();
    }
    await this.uiSettingsStorage.saveSettings(settings);
  }
}
