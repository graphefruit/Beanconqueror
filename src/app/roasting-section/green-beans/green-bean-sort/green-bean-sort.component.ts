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
import { addIcons } from 'ionicons';
import { calendarOutline, timeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { SheetCloseButtonComponent } from '../../../../components/sheet-close-button/sheet-close-button.component';
import { ItemButtonDirective } from '../../../../directive/item-button.directive';
import { BEAN_SORT_AFTER } from '../../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../../enums/beans/beanSortOrder';
import { IBeanPageSort } from '../../../../interfaces/bean/iBeanPageSort';
import {
  chooseSortAfter,
  chooseSortOrder,
} from '../../../../stores/beans/bean-sheet-rules';

/** A criterion of the sheet: what it sorts by, its icon and its text. */
interface SortChoice {
  readonly after: BEAN_SORT_AFTER;
  readonly icon: string;
  readonly label: string;
}

const SORTS: readonly SortChoice[] = [
  {
    after: BEAN_SORT_AFTER.NAME,
    icon: 'beanconqueror-filter-aa',
    label: 'BEAN_SORT_NAME_OF_BEAN',
  },
  {
    after: BEAN_SORT_AFTER.CREATION_DATE,
    icon: 'time-outline',
    label: 'BEAN_SORT_CREATION_DATE',
  },
  {
    after: BEAN_SORT_AFTER.PURCHASE_DATE,
    icon: 'calendar-outline',
    label: 'BEAN_SORT_PURCHASE_DATE',
  },
];

@Component({
  selector: 'app-green-bean-sort',
  templateUrl: './green-bean-sort.component.html',
  styleUrls: ['./green-bean-sort.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    ItemButtonDirective,
    IonHeader,
    IonContent,
    IonList,
    IonListHeader,
    IonGrid,
    IonRow,
    IonCol,
    IonItem,
    IonIcon,
    IonLabel,
    IonButton,
    SheetCloseButtonComponent,
  ],
})
export class GreenBeanSortComponent {
  private readonly modalController = inject(ModalController);

  public static readonly COMPONENT_ID = 'green-bean-sort';
  protected readonly beanSortOrderEnum = BEAN_SORT_ORDER;
  protected readonly sorts = SORTS;

  public readonly bean_filter = input.required<IBeanPageSort>();

  /** The sort as chosen in the sheet so far. */
  protected readonly sort = linkedSignal(() => ({ ...this.bean_filter() }));

  public constructor() {
    addIcons({ timeOutline, calendarOutline });
  }

  public useFilter(): void {
    void this.modalController.dismiss(
      {
        bean_filter: { ...this.sort() },
      },
      undefined,
      GreenBeanSortComponent.COMPONENT_ID,
    );
  }

  public resetFilter(): void {
    this.sort.set({
      sort_order: BEAN_SORT_ORDER.UNKOWN,
      sort_after: BEAN_SORT_AFTER.UNKOWN,
    });
    this.useFilter();
  }

  public setSortOrder(order: BEAN_SORT_ORDER): void {
    this.sort.update((sort) => chooseSortOrder(sort, order));
  }

  public setSortAfter(after: BEAN_SORT_AFTER): void {
    this.sort.update((sort) => chooseSortAfter(sort, after));
  }
}
