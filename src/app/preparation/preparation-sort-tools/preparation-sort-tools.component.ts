import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  linkedSignal,
} from '@angular/core';

import {
  IonCard,
  IonContent,
  IonFooter,
  IonHeader,
  IonItem,
  IonLabel,
  IonReorder,
  IonReorderGroup,
  ItemReorderEventDetail,
  ModalController,
  Platform,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import {
  ReorderButtonsComponent,
  ReorderMove,
} from '../../../components/reorder-buttons/reorder-buttons.component';
import { IPreparationTool } from '../../../interfaces/preparation/iPreparationTool';

@Component({
  selector: 'app-preparation-sort-tools',
  templateUrl: './preparation-sort-tools.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReorderButtonsComponent,
    TranslatePipe,
    IonHeader,
    IonContent,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonCard,
    IonReorderGroup,
    IonItem,
    IonLabel,
    IonReorder,
    IonFooter,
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
