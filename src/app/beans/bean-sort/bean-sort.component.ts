import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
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
import { chevronDownOutline, chevronUpOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { SheetCloseButtonComponent } from '../../../components/sheet-close-button/sheet-close-button.component';
import { ItemButtonDirective } from '../../../directive/item-button.directive';
import { BEAN_SORT_AFTER } from '../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../enums/beans/beanSortOrder';
import { IBeanPageSort } from '../../../interfaces/bean/iBeanPageSort';
import {
  chooseSortAfter,
  chooseSortOrder,
  extendedBeanSorts,
  MAIN_BEAN_SORTS,
} from '../../../stores/beans/bean-sheet-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';

@Component({
  selector: 'app-bean-sort',
  templateUrl: './bean-sort.component.html',
  styleUrls: ['./bean-sort.component.scss'],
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
export class BeanSortComponent {
  private readonly modalController = inject(ModalController);
  private readonly settingsStore = inject(SettingsStore);

  public static readonly COMPONENT_ID = 'bean-sort';
  protected readonly beanSortOrderEnum = BEAN_SORT_ORDER;
  protected readonly mainSorts = MAIN_BEAN_SORTS;

  public readonly bean_sort = input.required<IBeanPageSort>();

  /** The sort as chosen in the sheet so far. */
  protected readonly sort = linkedSignal(() => ({ ...this.bean_sort() }));
  protected readonly extendedSortActive = signal(false);

  /** The further criteria; of the dates only those the bean form asks for. */
  protected readonly extendedSorts = computed(() =>
    extendedBeanSorts(this.settingsStore.settings().bean_manage_parameters),
  );

  constructor() {
    addIcons({ chevronDownOutline, chevronUpOutline });
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      {
        bean_sort: undefined,
      },
      undefined,
      BeanSortComponent.COMPONENT_ID,
    );
  }

  public useFilter() {
    void this.modalController.dismiss(
      {
        bean_sort: { ...this.sort() },
      },
      undefined,
      BeanSortComponent.COMPONENT_ID,
    );
  }

  public resetFilter() {
    this.sort.set({
      sort_order: BEAN_SORT_ORDER.UNKOWN,
      sort_after: BEAN_SORT_AFTER.UNKOWN,
    });
    this.useFilter();
  }

  public setSortOrder(order: BEAN_SORT_ORDER) {
    this.sort.update((sort) => chooseSortOrder(sort, order));
  }

  public setSortAfter(after: BEAN_SORT_AFTER) {
    this.sort.update((sort) => chooseSortAfter(sort, after));
  }

  public toggleExtendSort() {
    this.extendedSortActive.update((active) => !active);
  }
}
