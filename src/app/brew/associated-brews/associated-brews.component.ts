import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { Announcer } from '../../../services/a11y/announcer.service';
import { listStatusSaid } from '../../../services/a11y/list-status';
import { UIAnalytics } from '../../../services/uiAnalytics';
import {
  BrewNarrowing,
  BrewRowRef,
  narrowRows,
  rowsOf,
} from '../../../stores/brews/brew-list-rules';
import {
  BrewCardRow,
  withDayHeads,
} from '../../../stores/brews/brew-list-view-rules';
import { BrewListStore } from '../../../stores/brews/brew-list.store';
import { CardLevelChoice } from '../../../stores/core/card-level-choice';
import { pluralKey } from '../../../stores/core/plural-key';
import { field } from '../../../stores/core/stored-entry-fields';
import { burrIdOfBrew } from '../../../stores/mills/burr-rules';
import { MillStore } from '../../../stores/mills/mill.store';
import { focusControl } from '../../settings/group/focus-setting';
import { BrewCardRowComponent } from '../brew-card-row/brew-card-row.component';
import { BrewCards } from '../brew-card-row/brew-cards';

/** The field of a brew that names an entry of each `type`; bean otherwise. */
const REF_OF_TYPE: Readonly<Record<string, BrewRowRef>> = {
  preparation: 'method_of_preparation',
  mill: 'mill',
  water: 'water',
  vessel: 'vessel',
};

@Component({
  selector: 'app-bean-associated-brews',
  templateUrl: './associated-brews.component.html',
  styleUrl: './associated-brews.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    VirtualListComponent,
    VirtualRowDirective,
    BrewCardRowComponent,
    TranslatePipe,
    IonHeader,
    IonContent,
    HeaderComponent,
    IonButton,
    IonIcon,
    IonFooter,
  ],
})
export class AssociatedBrewsComponent {
  private readonly modalController = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly brewList = inject(BrewListStore);
  private readonly millStore = inject(MillStore);
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  public static readonly COMPONENT_ID = 'associated-brews';

  /** Of several bags of one coffee those of all of them. */
  public readonly uuid = input.required<string | readonly string[]>();
  /** Whose brews: `bean`, `mill`, `preparation`, `water` or `vessel`. */
  public readonly type = input.required<string>();

  /**
   * Narrows the brews of a grinder to a bean, preparation and burrs;
   * `narrowLabel` names it on the chip that removes it.
   */
  public readonly narrowing = input<BrewNarrowing | undefined>(undefined);
  public readonly narrowLabel = input('');

  /** The narrowing is on until its chip is tapped. */
  protected readonly narrowed = linkedSignal(() => !!this.narrowing());

  /** Follows the brews, so a card action shows its change at once. */
  private readonly brews = computed(() => {
    const rows = rowsOf(
      this.brewList.rows(),
      REF_OF_TYPE[this.type()] ?? 'bean',
      this.uuid(),
    );
    const narrowing = this.narrowing();
    if (!narrowing || !this.narrowed()) {
      return rows;
    }
    const mill = this.millStore
      .entries()
      .find((entry) => entry.config.uuid === this.uuid());
    return narrowRows(rows, narrowing, (row) =>
      mill
        ? burrIdOfBrew(mill, { mill_burr: field(row.raw, 'mill_burr', '') })
        : '',
    );
  });
  /** The newest first, under the heads of their days, as the brew list shows them. */
  protected readonly rows = computed(() => withDayHeads(this.brews()));
  protected readonly rowKey = (row: BrewCardRow): string => row.key;
  private readonly content = viewChild(IonContent);
  private readonly list =
    viewChild<VirtualListComponent<BrewCardRow>>(VirtualListComponent);
  /** In the view chosen for the brew list. */
  protected readonly cards = new BrewCards(
    new CardLevelChoice('BREWS').level,
    this.content,
    this.list,
  );

  public constructor() {
    addIcons({ closeOutline });
  }

  /** Shows every brew again; the focus goes to Back, the chip is gone. */
  protected removeNarrowing(): void {
    this.narrowed.set(false);
    const count = this.rows().length;
    const words = pluralKey(
      'BREW_LIST_COUNT',
      count,
      this.translate.getCurrentLang() ?? 'en',
    );
    this.announcer.announce(
      listStatusSaid(
        {
          narrowed: false,
          status: '',
          count: this.translate.instant(words, { count }) as string,
        },
        this.narrowLabel(),
        (key, params) => this.translate.instant(key, params) as string,
      ),
    );
    afterNextRender(
      () => {
        const back = this.host.nativeElement.querySelector<HTMLElement>(
          'ion-header ion-button',
        );
        if (back) {
          void focusControl(back);
        }
      },
      { injector: this.injector },
    );
  }

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.SHOW_BREWS,
    );
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      AssociatedBrewsComponent.COMPONENT_ID,
    );
  }
}
