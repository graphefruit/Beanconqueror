import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import {
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { BrewInformationComponent } from '../../../components/brew-information/brew-information.component';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import {
  brewCardsShownWith,
  BrewOfRowPipe,
} from '../../../pipes/brew/brewOfRow';
import { UIAnalytics } from '../../../services/uiAnalytics';
import {
  BrewListRow,
  BrewRowRef,
  rowsOf,
} from '../../../stores/brews/brew-list-rules';
import { BrewListStore } from '../../../stores/brews/brew-list.store';

/** The field of a brew that names an entry of each `type`; bean otherwise. */
const REF_OF_TYPE: Readonly<Record<string, BrewRowRef>> = {
  preparation: 'method_of_preparation',
  mill: 'mill',
  water: 'water',
};

@Component({
  selector: 'app-bean-associated-brews',
  templateUrl: './associated-brews.component.html',
  styleUrls: ['./associated-brews.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    VirtualListComponent,
    VirtualRowDirective,
    BrewInformationComponent,
    BrewOfRowPipe,
    TranslatePipe,
    IonHeader,
    IonContent,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonIcon,
    IonFooter,
  ],
})
export class AssociatedBrewsComponent {
  private readonly modalController = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly brewList = inject(BrewListStore);

  public static readonly COMPONENT_ID = 'associated-brews';

  public readonly uuid = input.required<string>();
  /** Whose brews: `bean`, `mill`, `preparation` or `water`. */
  public readonly type = input.required<string>();

  /** Follows the brews, so a card action shows its change at once. */
  protected readonly rows = computed(() =>
    rowsOf(
      this.brewList.rows(),
      REF_OF_TYPE[this.type()] ?? 'bean',
      this.uuid(),
    ),
  );
  protected readonly shownWith = brewCardsShownWith();
  /** Brews of a bean show its share of a dose of several beans. */
  protected readonly forBean = computed(() =>
    (REF_OF_TYPE[this.type()] ?? 'bean') === 'bean' ? this.uuid() : '',
  );
  protected readonly rowKey = (row: BrewListRow): string => row.key;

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
