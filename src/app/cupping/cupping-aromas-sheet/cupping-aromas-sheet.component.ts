import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { IonContent, ModalController } from '@ionic/angular';

import {
  FlavorListComponent,
  ListedFlavor,
} from '../../../components/ui/flavor-list/flavor-list.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet, openSheet } from '../../../components/ui/sheet/open-sheet';

/** All aromas of a brew or bean to read, where the details show only the first. */
@Component({
  selector: 'app-cupping-aromas-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonContent, SheetHeadComponent, FlavorListComponent],
  template: `
    <app-sheet-head [title]="title()" (closed)="close($event)" />
    <ion-content class="ion-padding">
      <app-flavor-list [items]="items()" />
    </ion-content>
  `,
})
export class CuppingAromasSheetComponent {
  public readonly title = input.required<string>();
  public readonly items = input.required<readonly ListedFlavor[]>();

  public static async open(
    modalController: ModalController,
    tablet: boolean,
    title: string,
    items: readonly ListedFlavor[],
  ): Promise<void> {
    await openSheet(modalController, {
      component: CuppingAromasSheetComponent,
      props: { title, items },
      tablet,
    });
  }

  protected close(from: EventTarget | null): void {
    void closeSheet(from);
  }
}
