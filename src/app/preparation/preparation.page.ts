import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonBackButton,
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
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../classes/storedOrReported';
import { HeaderComponent } from '../../components/header/header.component';
import { PreparationInformationCardComponent } from '../../components/preparation-information-card/preparation-information-card.component';
import { SegmentLabelComponent } from '../../components/segment-label/segment-label.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../components/virtual-list/virtual-list.component';
import { SearchbarNameDirective } from '../../directive/searchbar-name.directive';
import { PREPARATION_SEGMENT } from '../../enums/preparations/preparationSegment';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { PreparationSortFilterHelperService } from '../../services/preparationSortFilterHelper/preparation-sort-filter-helper.service';
import { UIAlert } from '../../services/uiAlert';
import { UIPreparationHelper } from '../../services/uiPreparationHelper';
import { DeepReadonly } from '../../stores/core/read-only';
import {
  isSortActive,
  preparationCounts,
  preparationView,
} from '../../stores/preparations/preparation-rules';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { SettingsStore } from '../../stores/settings/settings.store';

type PreparationEntry = DeepReadonly<IPreparation>;

/** The key of a segment in the stored sorts. */
const SORT_KEY = {
  [PREPARATION_SEGMENT.OPEN]: 'OPEN',
  [PREPARATION_SEGMENT.ARCHIVE]: 'ARCHIVED',
} as const;

@Component({
  selector: 'preparation',
  templateUrl: './preparation.page.html',
  styleUrls: ['./preparation.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    SegmentLabelComponent,
    VirtualListComponent,
    VirtualRowDirective,
    PreparationInformationCardComponent,
    TranslatePipe,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonFab,
    IonFabButton,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonIcon,
    IonSearchbar,
    SearchbarNameDirective,
    IonButton,
    NgTemplateOutlet,
  ],
})
export class PreparationPage {
  private readonly preparationStore = inject(PreparationStore);
  private readonly settingsStore = inject(SettingsStore);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly preparationSortFilterHelper = inject(
    PreparationSortFilterHelperService,
  );

  private readonly list =
    viewChild<VirtualListComponent<PreparationEntry>>(VirtualListComponent);
  public readonly preparationKey = (preparation: PreparationEntry): string =>
    preparation.config.uuid;

  public readonly segment = signal<PREPARATION_SEGMENT>(
    PREPARATION_SEGMENT.OPEN,
  );
  /** The text in the search field, of the segment shown. */
  public readonly uiSearchText = signal('');
  private readonly searchText = {
    [PREPARATION_SEGMENT.OPEN]: signal(''),
    [PREPARATION_SEGMENT.ARCHIVE]: signal(''),
  };

  public readonly showArchive = computed(
    () => this.settingsStore.settings().show_archived_preparations,
  );
  public readonly counts = computed(() =>
    preparationCounts(this.preparationStore.entries()),
  );
  /** The methods of each segment after sort and search. */
  public readonly views = {
    [PREPARATION_SEGMENT.OPEN]: this.viewOf(PREPARATION_SEGMENT.OPEN),
    [PREPARATION_SEGMENT.ARCHIVE]: this.viewOf(PREPARATION_SEGMENT.ARCHIVE),
  };
  /** The methods of the segment shown. */
  public readonly preparations = computed(() => this.views[this.segment()]());

  public readonly isSortActive = computed(() =>
    isSortActive(this.sortOf(this.segment())),
  );
  public readonly isTextSearchActive = computed(
    () => this.searchText[this.segment()]() !== '',
  );
  /** Whether the search field and the sort button are shown. */
  public readonly showToolbar = computed(
    () =>
      this.preparations().length > 0 ||
      this.counts()[this.segment()] > 0 ||
      this.isTextSearchActive() ||
      this.isSortActive(),
  );

  public constructor() {
    addIcons({ add });
  }

  private sortOf(segment: PREPARATION_SEGMENT) {
    return this.settingsStore.settings().preparation_sort[SORT_KEY[segment]];
  }

  private viewOf(segment: PREPARATION_SEGMENT) {
    return computed(() =>
      preparationView(
        segment,
        this.preparationStore.entries(),
        this.searchText[segment](),
        this.sortOf(segment),
      ),
    );
  }

  public segmentChanged(): void {
    this.uiSearchText.set(this.searchText[this.segment()]());
    this.list()?.scrollToTop();
  }

  public async showSort(): Promise<void> {
    const segment = this.segment();
    const newSort = await this.preparationSortFilterHelper.showSort(
      this.sortOf(segment),
    );
    if (
      newSort &&
      (await storedOrReported(this.uiAlert, () =>
        this.settingsStore.update((settings) => {
          settings.preparation_sort[SORT_KEY[segment]] = newSort;
        }),
      ))
    ) {
      this.list()?.scrollToTop();
    }
  }

  public research(): void {
    this.searchText[this.segment()].set(this.uiSearchText());
    this.list()?.scrollToTop();
  }

  public async add(): Promise<void> {
    await this.uiPreparationHelper.addPreparation();
  }
}

export default PreparationPage;
