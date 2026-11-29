import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Signal,
  signal,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import {
  IonButton,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonLabel,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, settingsOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { Brew } from '../../classes/brew/brew';
import { BrewInformationComponent } from '../../components/brew-information/brew-information.component';
import { HeaderButtonComponent } from '../../components/header/header-button.component';
import { HeaderComponent } from '../../components/header/header.component';
import { SegmentLabelComponent } from '../../components/segment-label/segment-label.component';
import { ListAnchor } from '../../components/virtual-list/virtual-list-anchor';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../components/virtual-list/virtual-list.component';
import { LongPressDirective } from '../../directive/long-press.directive';
import { SearchbarNameDirective } from '../../directive/searchbar-name.directive';
import { BREW_ACTION } from '../../enums/brews/brewAction';
import { IBrewPageFilter } from '../../interfaces/brew/iBrewPageFilter';
import { IBrewPageSort } from '../../interfaces/brew/iBrewPageSort';
import { BrewOfRowPipe } from '../../pipes/brew/brewOfRow';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import {
  BrewListRow,
  BrewSegment,
  filterAndSort,
  isFilterActive,
  isSortActive,
  search,
} from '../../stores/brews/brew-list-rules';
import { BrewListStore } from '../../stores/brews/brew-list.store';
import { DeepReadonly, toPlainData } from '../../stores/core/read-only';
import { SettingsStore } from '../../stores/settings/settings.store';
import { WaterStore } from '../../stores/waters/water.store';
import { BrewFilterComponent } from './brew-filter/brew-filter.component';

/** The key of each segment in the settings. */
const SETTINGS_KEY = { open: 'OPEN', archive: 'ARCHIVED' } as const;

@Component({
  selector: 'brew',
  templateUrl: './brew.page.html',
  styleUrls: ['./brew.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    SegmentLabelComponent,
    RouterLink,
    NgTemplateOutlet,
    VirtualListComponent,
    VirtualRowDirective,
    BrewInformationComponent,
    BrewOfRowPipe,
    TranslatePipe,
    IonHeader,
    HeaderComponent,
    HeaderButtonComponent,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonSearchbar,
    SearchbarNameDirective,
    IonIcon,
    IonButton,
    IonFab,
    IonFabButton,
    LongPressDirective,
  ],
})
export class BrewPage {
  private readonly modalCtrl = inject(ModalController);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly brewList = inject(BrewListStore);
  private readonly settingsStore = inject(SettingsStore);
  private readonly settings = this.settingsStore.settings;
  private readonly waters = inject(WaterStore);

  private readonly list =
    viewChild<VirtualListComponent<BrewListRow>>(VirtualListComponent);
  public readonly rowKey = (row: BrewListRow): string => row.key;

  public readonly segment = signal<BrewSegment>('open');
  /** The text in the search field, of the segment shown. */
  public readonly uiSearchText = signal('');
  private readonly searchText: Record<BrewSegment, WritableSignal<string>> = {
    open: signal(''),
    archive: signal(''),
  };

  /**
   * What a card shows besides its stored brew: the settings and the names of
   * beans, grinders, preparation methods and waters. A change gives the
   * cards shown new brews, so that they show it.
   */
  public readonly shownWith = computed(() => ({
    settings: this.settings(),
    references: this.brewList.references(),
    waters: this.waters.entries(),
  }));

  public readonly showArchive = computed(
    () => !!this.settings().show_archived_brews,
  );
  public readonly count = computed(() => this.brewList.segments().count);

  /** The brews of each segment after filter, sort and search. */
  public readonly rows: Record<BrewSegment, Signal<readonly BrewListRow[]>> = {
    open: this.rowsOf('open'),
    archive: this.rowsOf('archive'),
  };

  public readonly segmentShown = computed(
    () => this.segment() === 'open' || this.showArchive(),
  );
  public readonly shownRows = computed(() =>
    this.segmentShown() ? this.rows[this.segment()]() : [],
  );

  public readonly isCollapseActive = computed(
    () => !!this.settings().brew_collapsed[SETTINGS_KEY[this.segment()]],
  );
  public readonly isSortActive = computed(() =>
    isSortActive(this.sortOf(this.segment())),
  );
  public readonly isFilterActive = computed(() =>
    isFilterActive(
      this.filterOf(this.segment()),
      this.searchText[this.segment()](),
      this.settings().brew_rating,
    ),
  );
  /** Whether the search field and the buttons next to it are shown. */
  public readonly showToolbar = computed(
    () =>
      this.shownRows().length > 0 ||
      // Brews that filter or search leave out.
      this.brewList.segments()[this.segment()].length > 0 ||
      this.isFilterActive(),
  );

  /** Where each segment was left, to return to it. */
  private readonly anchors: Record<BrewSegment, ListAnchor | null> = {
    open: null,
    archive: null,
  };
  private shownSegment: BrewSegment = 'open';

  public constructor() {
    addIcons({ add, settingsOutline });
    inject(UIBrewStorage)
      .attachOnEvent()
      .pipe(takeUntilDestroyed())
      .subscribe((change?: { uuid?: string }) => {
        // A brew added or changed, also on another tab, is brought on the
        // screen.
        if (change?.uuid) {
          this.bringOnScreen(change.uuid);
        }
      });
  }

  private filterOf(segment: BrewSegment): DeepReadonly<IBrewPageFilter> {
    return this.settings().brew_filter[SETTINGS_KEY[segment]];
  }

  private sortOf(segment: BrewSegment): DeepReadonly<IBrewPageSort> {
    return this.settings().brew_sort[SETTINGS_KEY[segment]];
  }

  private rowsOf(segment: BrewSegment): Signal<readonly BrewListRow[]> {
    // Apart from the search, so that typing does not sort again.
    const sorted = computed(() =>
      filterAndSort(
        this.brewList.segments()[segment],
        this.filterOf(segment),
        this.sortOf(segment),
        this.brewList.references(),
      ),
    );
    return computed(() =>
      search(
        sorted(),
        this.searchText[segment]().toLowerCase(),
        this.brewList.references(),
      ),
    );
  }

  /** The list does so once it shows its new rows, after the next render. */
  private bringOnScreen(uuid: string): void {
    const row = this.shownRows().find((shown) => shown.uuid === uuid);
    if (row) {
      this.list()?.scrollToKey(row.key);
    }
  }

  public segmentChanged() {
    this.uiSearchText.set(this.searchText[this.segment()]());
    const list = this.list();
    if (list) {
      this.anchors[this.shownSegment] = list.anchor();
    }
    this.shownSegment = this.segment();
    list?.restore(this.anchors[this.shownSegment]);
  }

  public async add() {
    await this.uiBrewHelper.addBrew();
  }

  /** After an action on a card the list stays with its brew. */
  public brewAction(event?: [BREW_ACTION, Brew]): void {
    const uuid = event?.[1]?.config?.uuid;
    if (uuid) {
      this.bringOnScreen(uuid);
    }
  }

  public async toggleCollapseBrews() {
    const key = SETTINGS_KEY[this.segment()];
    await this.settingsStore.update((draft) => {
      draft.brew_collapsed[key] = !draft.brew_collapsed[key];
    });
    this.list()?.measure();
    this.list()?.scrollToTop();
  }

  public async showSort() {
    const key = SETTINGS_KEY[this.segment()];
    const newSort: IBrewPageSort | undefined = await this.uiBrewHelper.showSort(
      this.sortOf(this.segment()),
    );
    if (newSort) {
      await this.settingsStore.update((draft) => {
        draft.brew_sort[key] = newSort;
      });
      this.list()?.scrollToTop();
    }
  }

  public async showFilter() {
    const segment = this.segment();
    const modal = await this.modalCtrl.create({
      component: BrewFilterComponent,
      cssClass: 'popover-actions',
      id: BrewFilterComponent.COMPONENT_ID,
      componentProps: {
        brew_filter: toPlainData(this.filterOf(segment)),
        segment,
      },
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 1,
    });
    await modal.present();
    const modalData = await modal.onWillDismiss<{
      brew_filter?: IBrewPageFilter;
    }>();
    const newFilter = modalData?.data?.brew_filter;
    if (newFilter !== undefined) {
      await this.settingsStore.update((draft) => {
        draft.brew_filter[SETTINGS_KEY[segment]] = newFilter;
      });
    }
    this.list()?.scrollToTop();
  }

  public research() {
    this.searchText[this.segment()].set(this.uiSearchText());
    this.list()?.scrollToTop();
  }

  public async longPressAdd(_event) {
    _event.target.blur();
    _event.cancelBubble = true;
    _event.preventDefault();
    _event.stopImmediatePropagation();
    _event.stopPropagation();

    await this.uiBrewHelper.longPressAddBrew();
  }
}

export default BrewPage;
