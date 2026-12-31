import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { IonContent, ModalController } from '@ionic/angular';

import {
  FlavorListComponent,
  ListedFlavor,
} from '../../../components/ui/flavor-list/flavor-list.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet, openSheet } from '../../../components/ui/sheet/open-sheet';

/** Aromas under the name of their main group of the wheel. */
interface ListedGroup {
  readonly key: string;
  readonly title: string;
  readonly items: readonly ListedFlavor[];
}

/**
 * All aromas of a brew or bean to read, by the main groups of the wheel,
 * where the details show only the first.
 */
@Component({
  selector: 'app-cupping-aromas-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonContent,
    SheetEdgeComponent,
    SheetHeadComponent,
    FlavorListComponent,
  ],
  styles: `
    h2 {
      margin: var(--bq-space-4) 0 var(--bq-space-1);
      font-size: var(--bq-type-caption);
      font-weight: 600;
      color: var(--bq-text-secondary);
    }

    h2:first-child {
      margin-top: 0;
    }
  `,
  template: `
    <app-sheet-head [title]="title()" (closed)="close($event)" />
    <ion-content class="ion-padding">
      <app-sheet-edge />
      @for (group of groups(); track group.key) {
        <h2>{{ group.title }}</h2>
        <app-flavor-list [items]="group.items" />
      }
    </ion-content>
  `,
})
export class CuppingAromasSheetComponent {
  public readonly title = input.required<string>();
  public readonly groups = input.required<readonly ListedGroup[]>();

  public static async open(
    modalController: ModalController,
    tablet: boolean,
    title: string,
    groups: readonly ListedGroup[],
  ): Promise<void> {
    await openSheet(modalController, {
      component: CuppingAromasSheetComponent,
      props: { title, groups },
      tablet,
    });
  }

  protected close(from: EventTarget | null): void {
    void closeSheet(from);
  }
}
