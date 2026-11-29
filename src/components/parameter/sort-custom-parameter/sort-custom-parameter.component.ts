import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import {
  IonCard,
  IonItem,
  IonLabel,
  IonReorder,
  IonReorderGroup,
  IonTitle,
  ItemReorderEventDetail,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import SETTINGS_TRACKING from '../../../data/tracking/settingsTracking';
import { UIAnalytics } from '../../../services/uiAnalytics';
import {
  ReorderButtonsComponent,
  ReorderMove,
} from '../../reorder-buttons/reorder-buttons.component';
import { brewOrderEntries, BrewPhase, movedBrewOrder } from '../brew-order';
import {
  CustomParameterEditor,
  CustomParameters,
} from '../custom-parameter-editor';

@Component({
  selector: 'sort-custom-parameter',
  templateUrl: './sort-custom-parameter.component.html',
  styleUrls: ['./sort-custom-parameter.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReorderButtonsComponent,
    TranslatePipe,
    IonCard,
    IonTitle,
    IonReorderGroup,
    IonItem,
    IonLabel,
    IonReorder,
  ],
})
export class SortCustomParameterComponent {
  private readonly uiAnalytics = inject(UIAnalytics);

  public readonly data = input.required<CustomParameters>();

  private readonly editor = new CustomParameterEditor();
  /** A method's order changes in its copy, which stays the same object. */
  private readonly reordered = signal(0);
  protected readonly orders = computed(() => {
    this.reordered();
    const order = this.data().brew_order;
    return {
      before: brewOrderEntries(order, 'before'),
      while: brewOrderEntries(order, 'while'),
      after: brewOrderEntries(order, 'after'),
    };
  });

  protected reorder(
    event: CustomEvent<ItemReorderEventDetail>,
    phase: BrewPhase,
  ): void {
    // The list keeps the place the field was dropped at.
    event.detail.complete();
    this.move(event.detail, phase);
  }

  /** The same move as a drag, made with the buttons of an entry. */
  protected move({ from, to }: ReorderMove, phase: BrewPhase): void {
    const data = this.data();
    if (data instanceof Preparation) {
      this.uiAnalytics.trackEvent(
        PREPARATION_TRACKING.TITLE,
        PREPARATION_TRACKING.ACTIONS.REORDER_BREW,
      );
    } else {
      this.uiAnalytics.trackEvent(
        SETTINGS_TRACKING.TITLE,
        SETTINGS_TRACKING.ACTIONS.REORDER_BREW,
      );
    }
    const order = movedBrewOrder(this.orders()[phase], from, to);
    void this.editor.reorder(data, phase, order);
    this.reordered.update((count) => count + 1);
  }
}
