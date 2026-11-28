import {
  ChangeDetectionStrategy,
  Component,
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
  styleUrls: ['./preparation-sort-tools.component.scss'],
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

  // Set by the preparation helper through the modal's componentProps: the
  // method of the edit form, whose tools are sorted in place. The form
  // stores them with its "Save".
  public readonly preparation = input.required<{
    readonly tools: IPreparationTool[];
  }>();

  /** The tools in the order shown. */
  public readonly tools = linkedSignal<readonly IPreparationTool[]>(() => [
    ...this.preparation().tools,
  ]);

  public reorderTool(ev: CustomEvent<ItemReorderEventDetail>): void {
    this.moveTool(ev.detail);
    // Places the dragged item in the DOM where the gesture ended.
    ev.detail.complete();
  }

  /** The same move as a drag, made with the buttons of an entry. */
  public moveTool({ from, to }: ReorderMove): void {
    const tools = this.preparation().tools;
    tools.splice(to, 0, tools.splice(from, 1)[0]);
    this.tools.set([...tools]);
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      undefined,
      undefined,
      PreparationSortToolsComponent.COMPONENT_ID,
    );
  }
}
