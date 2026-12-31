import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';

import { IonContent, ModalController } from '@ionic/angular';

import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet, openSheet } from '../../../components/ui/sheet/open-sheet';
import {
  HomeRepeatRowsComponent,
  RepeatRowView,
} from '../home-repeat-rows/home-repeat-rows.component';

/**
 * "Repeat › All": the rows of every method, as Home shows its first three.
 * Resolves the uuid of the brew tapped.
 */
@Component({
  selector: 'app-home-repeat-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonContent,
    SheetEdgeComponent,
    SheetHeadComponent,
    HomeRepeatRowsComponent,
  ],
  styles: `
    app-home-repeat-rows {
      display: block;
      padding-block: var(--bq-space-2) var(--bq-space-4);
    }
  `,
  template: `
    <app-sheet-head [title]="title()" (closed)="close($event)" />
    <ion-content>
      <app-sheet-edge />
      <app-home-repeat-rows [rows]="rows()" (chosen)="choose($event)" />
    </ion-content>
  `,
})
export class HomeRepeatSheetComponent {
  public readonly title = input.required<string>();
  public readonly rows = input.required<readonly RepeatRowView[]>();

  private readonly modalController = inject(ModalController);

  public static async pick(
    modalController: ModalController,
    tablet: boolean,
    title: string,
    rows: readonly RepeatRowView[],
  ): Promise<string | undefined> {
    const { data } = await openSheet<string>(modalController, {
      component: HomeRepeatSheetComponent,
      props: { title, rows },
      tablet,
    });
    return data;
  }

  protected choose(key: string): void {
    void this.modalController.dismiss(key, 'chosen');
  }

  protected close(from: EventTarget | null): void {
    void closeSheet(from);
  }
}
