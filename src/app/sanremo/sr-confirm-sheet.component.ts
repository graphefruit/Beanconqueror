import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SheetEdgeComponent } from '../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../components/ui/sheet-head/sheet-head.component';
import { closeSrSheet, openSrSheet, SR_APPLY } from './sr-sheet';

/**
 * A question before something is overwritten or deleted: what happens, and
 * "Cancel" below the answer. The focus starts on "Cancel", the safe answer.
 */
@Component({
  selector: 'app-sr-confirm-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    SheetEdgeComponent,
    SheetHeadComponent,
    TranslatePipe,
    IonButton,
    IonContent,
    IonFooter,
  ],
  styleUrl: './sr-sheet.scss',
  template: `
    <app-sheet-head [title]="title()" (closed)="close($event)" />
    <ion-content>
      <app-sheet-edge />
      <div class="sr-body">
        <p class="sr-text">{{ text() }}</p>
      </div>
    </ion-content>
    <ion-footer class="ion-no-border">
      <div class="sr-foot question">
        <ion-button
          class="bq-primary main"
          color="accent"
          (click)="close($event.target, true)"
        >
          {{ confirm() }}
        </ion-button>
        <ion-button
          class="bq-text quiet"
          fill="clear"
          data-sr-focus
          (click)="close($event.target)"
        >
          {{ 'CANCEL' | translate }}
        </ion-button>
      </div>
    </ion-footer>
  `,
})
export class SrConfirmSheetComponent {
  public readonly title = input.required<string>();
  public readonly text = input.required<string>();
  /** The word of the answer, e.g. "Überschreiben". */
  public readonly confirm = input.required<string>();

  /** Resolves true only for the answer, not for Cancel, ✕ or a tap beside. */
  public static async ask(
    modalController: ModalController,
    tablet: boolean,
    props: { title: string; text: string; confirm: string },
  ): Promise<boolean> {
    const { role } = await openSrSheet(
      modalController,
      tablet,
      SrConfirmSheetComponent,
      props,
      props.title,
    );
    return role === SR_APPLY;
  }

  protected close(from: EventTarget | null, confirmed = false): void {
    void closeSrSheet(from, undefined, confirmed ? SR_APPLY : 'cancel');
  }
}
