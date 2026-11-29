import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
} from '@angular/core';

import {
  IonButton,
  IonCol,
  IonContent,
  IonGrid,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonRow,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SheetCloseButtonComponent } from '../../../components/sheet-close-button/sheet-close-button.component';
import { ItemButtonDirective } from '../../../directive/item-button.directive';
import { BREW_SORT_AFTER } from '../../../enums/brews/brewSortAfter';
import { BREW_SORT_ORDER } from '../../../enums/brews/brewSortOrder';
import { IBrewPageSort } from '../../../interfaces/brew/iBrewPageSort';
import {
  chooseSortAfter,
  chooseSortOrder,
} from '../../../stores/brews/brew-list-rules';

/** A criterion of the sheet: what it sorts by, its icon and its text. */
interface SortChoice {
  readonly after: BREW_SORT_AFTER;
  readonly icon: string;
  readonly label: string;
}

const S = BREW_SORT_AFTER;
const SORTS: readonly SortChoice[] = [
  { after: S.BREW_DATE, icon: 'clock', label: 'BREW_CREATION_DATE' },
  { after: S.RATING, icon: 'brew-rating-empty', label: 'BREW_DATA_RATING' },
  {
    after: S.PREPARATION,
    icon: 'preparation',
    label: 'BREW_DATA_PREPARATION_METHOD',
  },
  { after: S.GRINDER, icon: 'pepper-mill', label: 'BREW_DATA_MILL' },
  { after: S.BEAN_NAME, icon: 'filter-aa', label: 'BEAN_SORT_NAME_OF_BEAN' },
].map((sort) => ({ ...sort, icon: `beanconqueror-${sort.icon}` }));

@Component({
  selector: 'app-brew-sort',
  templateUrl: './brew-sort.component.html',
  styleUrls: ['./brew-sort.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    ItemButtonDirective,
    IonHeader,
    IonContent,
    IonList,
    IonListHeader,
    IonItem,
    IonGrid,
    IonRow,
    IonCol,
    IonIcon,
    IonLabel,
    IonButton,
    SheetCloseButtonComponent,
  ],
})
export class BrewSortComponent {
  private readonly modalController = inject(ModalController);

  public static readonly COMPONENT_ID = 'brew-sort';
  protected readonly brewSortOrderEnum = BREW_SORT_ORDER;
  protected readonly sorts = SORTS;

  public readonly brew_sort = input.required<IBrewPageSort>();

  /** The sort as chosen in the sheet so far. */
  protected readonly sort = linkedSignal(() => ({ ...this.brew_sort() }));

  public dismiss(): void {
    void this.modalController.dismiss(
      {
        brew_sort: undefined,
      },
      undefined,
      BrewSortComponent.COMPONENT_ID,
    );
  }

  public useFilter() {
    void this.modalController.dismiss(
      {
        brew_sort: { ...this.sort() },
      },
      undefined,
      BrewSortComponent.COMPONENT_ID,
    );
  }

  public resetFilter() {
    this.sort.set({
      sort_order: BREW_SORT_ORDER.DESCENDING,
      sort_after: BREW_SORT_AFTER.BREW_DATE,
    });
    this.useFilter();
  }

  public setSortOrder(order: BREW_SORT_ORDER) {
    this.sort.update((sort) => chooseSortOrder(sort, order));
  }

  public setSortAfter(after: BREW_SORT_AFTER) {
    this.sort.update((sort) => chooseSortAfter(sort, after));
  }
}
