import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  linkedSignal,
} from '@angular/core';

import {
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonReorder,
  IonReorderGroup,
  ItemReorderEventDetail,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { reorderThreeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import {
  ReorderButtonsComponent,
  ReorderMove,
} from '../../../components/reorder-buttons/reorder-buttons.component';
import { IPreparationTool } from '../../../interfaces/preparation/iPreparationTool';

/**
 * "Sort accessories": all accessories of a method, each with a handle to drag it and, as
 * dragging is never the only way, buttons that move it one place up or down. It closes with
 * the new order.
 */
@Component({
  selector: 'app-preparation-sort-tools',
  templateUrl: './preparation-sort-tools.component.html',
  styleUrl: '../../equipment/order-rows.scss',
  // As large as the arrows beside it.
  styles: `
    ion-reorder ion-icon {
      font-size: var(--bq-space-6);
      color: var(--bq-text-secondary);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    ReorderButtonsComponent,
    TranslatePipe,
    IonHeader,
    IonContent,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonReorderGroup,
    IonIcon,
    IonItem,
    IonList,
    IonReorder,
  ],
})
export class PreparationSortToolsComponent {
  private readonly modalController = inject(ModalController);

  public static COMPONENT_ID: string = 'preparation-sort-tools';

  // Set through the modal's componentProps. The dialog leaves it as it is and
  // closes with the tools in their new order.
  public readonly preparation = input.required<{
    readonly tools: readonly IPreparationTool[];
  }>();

  /** The tools in the order shown. */
  public readonly tools = linkedSignal<readonly IPreparationTool[]>(() => [
    ...this.preparation().tools,
  ]);

  public constructor() {
    addIcons({ reorderThreeOutline });
    // Android's back closes the dialog above its own overlay handler, so the
    // order goes back with it as with "Back".
    const back = inject(Platform).backButton.subscribeWithPriority(101, () =>
      this.dismiss(),
    );
    inject(DestroyRef).onDestroy(() => back.unsubscribe());
  }

  public reorderTool(ev: CustomEvent<ItemReorderEventDetail>): void {
    this.moveTool(ev.detail);
    // Places the dragged item in the DOM where the gesture ended.
    ev.detail.complete();
  }

  /** The same move as a drag, made with the buttons of an entry. */
  public moveTool({ from, to }: ReorderMove): void {
    this.tools.update((shown) => {
      const tools = [...shown];
      tools.splice(to, 0, tools.splice(from, 1)[0]);
      return tools;
    });
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      this.tools(),
      undefined,
      PreparationSortToolsComponent.COMPONENT_ID,
    );
  }
}
