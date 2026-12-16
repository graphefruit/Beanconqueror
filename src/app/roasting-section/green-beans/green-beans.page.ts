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
  IonHeader,
  IonIcon,
  IonLabel,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../../classes/storedOrReported';
import { GreenBeanInformationComponent } from '../../../components/green-bean-information/green-bean-information.component';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { IBeanPageSort } from '../../../interfaces/bean/iBeanPageSort';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { UIAlert } from '../../../services/uiAlert';
import { UIGreenBeanHelper } from '../../../services/uiGreenBeanHelper';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  GreenBeanSegment,
  greenBeanView,
  isSortActive,
  SORT_KEY,
} from '../../../stores/green-beans/green-bean-rules';
import { GreenBeanStore } from '../../../stores/green-beans/green-bean.store';
import {
  byArchive,
  byName,
} from '../../../stores/roasting-machines/roasting-machine-rules';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { GreenBeanSortComponent } from './green-bean-sort/green-bean-sort.component';

type GreenBeanEntry = DeepReadonly<IGreenBean>;

@Component({
  selector: 'app-green-beans',
  templateUrl: './green-beans.page.html',
  styleUrls: ['./green-beans.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    VirtualListComponent,
    VirtualRowDirective,
    GreenBeanInformationComponent,
    TranslatePipe,
    HeaderComponent,
    HeaderButtonComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonSearchbar,
    SearchbarNameDirective,
    IonIcon,
    IonButton,
  ],
})
export class GreenBeansPage {
  private readonly modalController = inject(ModalController);
  private readonly greenBeanStore = inject(GreenBeanStore);
  private readonly settingsStore = inject(SettingsStore);
  private readonly settingsCommands = inject(SettingsCommands);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiGreenBeanHelper = inject(UIGreenBeanHelper);

  private readonly list =
    viewChild<VirtualListComponent<GreenBeanEntry>>(VirtualListComponent);
  public readonly greenBeanKey = (greenBean: GreenBeanEntry): string =>
    greenBean.config.uuid;

  public readonly segment = signal<GreenBeanSegment>('open');
  /** The text in the search field, of the segment shown. */
  public readonly uiSearchText = signal('');
  private readonly searchText = { open: signal(''), archive: signal('') };

  // As it always has, the tab follows the setting of the green beans and its
  // list the one of the beans.
  public readonly showArchiveTab = computed(
    () => this.settingsStore.settings().show_archived_green_beans,
  );
  /** Whether the segment shown lists its green beans. */
  public readonly listShown = computed(
    () =>
      this.segment() === 'open' ||
      this.settingsStore.settings().show_archived_beans,
  );

  private readonly lists = computed(() =>
    // Green beans keep the truthy rule of beans; only equipment is strict.
    byArchive(byName(this.greenBeanStore.entries()), (bean) => !!bean.finished),
  );
  /** The green beans of the segment shown after sort and search. */
  public readonly greenBeans = computed(() => {
    const segment = this.segment();
    return this.listShown()
      ? greenBeanView(
          this.lists()[segment],
          this.searchText[segment](),
          this.sortOf(segment),
        )
      : [];
  });

  /** Whether a sort is chosen or a text searched for in the segment shown. */
  public readonly isFilterActive = computed(
    () =>
      isSortActive(this.sortOf(this.segment())) ||
      this.searchText[this.segment()]() !== '',
  );
  /** Whether the search field and the sort button are shown. */
  public readonly showToolbar = computed(
    () =>
      this.listShown() &&
      (this.greenBeans().length > 0 || this.isFilterActive()),
  );

  private sortOf(segment: GreenBeanSegment): DeepReadonly<IBeanPageSort> {
    return this.settingsStore.settings().green_bean_sort[SORT_KEY[segment]];
  }

  public segmentChanged(): void {
    this.uiSearchText.set(this.searchText[this.segment()]());
    this.list()?.scrollToTop();
  }

  public research(): void {
    this.searchText[this.segment()].set(this.uiSearchText());
    this.list()?.scrollToTop();
  }

  public async add(): Promise<void> {
    await this.uiGreenBeanHelper.addGreenBean();
  }

  public async showFilter(): Promise<void> {
    const segment = this.segment();
    const modal = await this.modalController.create({
      component: GreenBeanSortComponent,
      cssClass: 'popover-actions',
      showBackdrop: true,
      id: GreenBeanSortComponent.COMPONENT_ID,
      componentProps: { bean_filter: { ...this.sortOf(segment) } },
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 1,
    });
    await modal.present();
    const chosen = (
      (await modal.onWillDismiss()) as
        { data?: { bean_filter?: IBeanPageSort } } | undefined
    )?.data?.bean_filter;
    if (
      chosen !== undefined &&
      (await storedOrReported(this.uiAlert, () =>
        this.settingsCommands.change({
          green_bean_sort: { [SORT_KEY[segment]]: chosen },
        }),
      ))
    ) {
      this.list()?.scrollToTop();
    }
  }
}

export default GreenBeansPage;
