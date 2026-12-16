import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { IonContent, ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { CuppingRadarComponent } from '../../../components/cupping-radar/cupping-radar.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet, openSheet } from '../../../components/ui/sheet/open-sheet';
import { ICupping } from '../../../interfaces/cupping/iCupping';

/**
 * The cupping of a brew as its diagram, only to read: the details open it;
 * cupping again goes through "Taste" in the sheet of the brew.
 */
@Component({
  selector: 'app-brew-cupping-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonContent,
    SheetHeadComponent,
    CuppingRadarComponent,
  ],
  template: `
    <app-sheet-head
      [title]="'BREW_DETAIL_CUPPING_CHART' | translate"
      (closed)="close($event)"
    />
    <ion-content>
      <cupping-radar [cupping]="cupping()" [readonly]="true" />
    </ion-content>
  `,
})
export class BrewCuppingChartComponent {
  public readonly cupping = input.required<ICupping>();

  /** Shows the diagram of `cupping` until it is closed. */
  public static async open(
    modalController: ModalController,
    cupping: ICupping,
    tablet: boolean,
  ): Promise<void> {
    await openSheet(modalController, {
      component: BrewCuppingChartComponent,
      props: { cupping },
      tablet,
    });
  }

  protected close(from: EventTarget | null): void {
    void closeSheet(from);
  }
}
