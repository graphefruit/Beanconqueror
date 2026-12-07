import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
} from '@angular/core';

import {
  IonCard,
  IonItem,
  IonLabel,
  IonReorder,
  IonReorderGroup,
  ItemReorderEventDetail,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import SETTINGS_TRACKING from '../../../data/tracking/settingsTracking';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { movedBrewFields } from '../../../stores/brews/brew-field-order-rules';
import { brewOrderEntries } from '../../../stores/brews/brew-field-rows-rules';
import {
  ReorderButtonsComponent,
  ReorderMove,
} from '../../reorder-buttons/reorder-buttons.component';
import {
  CustomParameterEditor,
  CustomParameters,
} from '../custom-parameter-editor';

/** All fields in one list, sorted by dragging or with the buttons of each. */
@Component({
  selector: 'sort-custom-parameter',
  templateUrl: './sort-custom-parameter.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReorderButtonsComponent,
    TranslatePipe,
    IonCard,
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
  /**
   * The shown order: moved at once, and read again when it was not stored.
   * A method's order changes in its copy, which stays the same object.
   */
  protected readonly entries = linkedSignal(() =>
    brewOrderEntries(this.data().brew_order),
  );

  protected reorder(event: CustomEvent<ItemReorderEventDetail>): void {
    // The list keeps the place the field was dropped at.
    event.detail.complete();
    void this.move(event.detail);
  }

  /** The same move as a drag, made with the buttons of an entry. */
  protected async move({ from, to }: ReorderMove): Promise<void> {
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
    const moved = movedBrewFields(this.entries(), from, to);
    this.entries.set(moved);
    const stored = await this.editor.reorder(
      data,
      moved.map((entry) => entry.key),
    );
    if (!stored) {
      this.entries.set(brewOrderEntries(this.data().brew_order));
    }
  }
}
