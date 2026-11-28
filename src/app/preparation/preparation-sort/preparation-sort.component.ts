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
import { PREPARATION_SORT_AFTER } from '../../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../../enums/preparations/preparationSortOrder';
import { IPreparationPageSort } from '../../../interfaces/preparation/iPreparationPageSort';

@Component({
  selector: 'app-preparation-sort',
  templateUrl: './preparation-sort.component.html',
  styleUrls: ['./preparation-sort.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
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
export class PreparationSortComponent {
  private readonly modalController = inject(ModalController);

  public static readonly COMPONENT_ID = 'preparation-sort';
  public preparationSortAfterEnum = PREPARATION_SORT_AFTER;
  public preparationSortOrderEnum = PREPARATION_SORT_ORDER;

  // Set by the sort helper through the modal's componentProps.
  public readonly preparation_sort = input.required<IPreparationPageSort>();

  /** The sort being chosen, from the one in use. */
  public readonly filter = linkedSignal<IPreparationPageSort>(() => ({
    ...this.preparation_sort(),
  }));

  public useFilter() {
    void this.modalController.dismiss(
      { preparation_sort: { ...this.filter() } },
      undefined,
      PreparationSortComponent.COMPONENT_ID,
    );
  }

  public resetFilter() {
    this.filter.set({
      sort_order: PREPARATION_SORT_ORDER.UNKNOWN,
      sort_after: PREPARATION_SORT_AFTER.UNKNOWN,
    });
    this.useFilter();
  }

  public setSortOrder(_order: PREPARATION_SORT_ORDER) {
    this.filter.update((filter) => ({
      sort_order: _order,
      /**Preset the first sort if nothing is selected yet**/
      sort_after:
        filter.sort_after === PREPARATION_SORT_AFTER.UNKNOWN
          ? PREPARATION_SORT_AFTER.NAME
          : filter.sort_after,
    }));
  }

  public setSortAfter(_sort: PREPARATION_SORT_AFTER) {
    this.filter.update((filter) => ({
      sort_after: _sort,
      sort_order:
        filter.sort_order === PREPARATION_SORT_ORDER.UNKNOWN
          ? PREPARATION_SORT_ORDER.ASCENDING
          : filter.sort_order,
    }));
  }
}
