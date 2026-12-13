import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { closeSrSheet, openSrSheet, SR_APPLY } from './sr-sheet';

/**
 * A question before something is overwritten or deleted: what happens, and
 * "Cancel" beside the answer. The focus starts on "Cancel", the safe answer.
 */
@Component({
  selector: 'app-sr-confirm-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonButton,
    IonButtons,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonToolbar,
  ],
  styleUrl: './sr-sheet.scss',
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="sr-sheet-head">
        <ion-buttons slot="start">
          <ion-button
            [attr.aria-label]="'CLOSE' | translate"
            (click)="close($event.target)"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <h1 class="sr-sheet-title">{{ title() }}</h1>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="sr-body">
        <p class="sr-text">{{ text() }}</p>
      </div>
    </ion-content>
    <ion-footer class="ion-no-border">
      <div class="sr-foot">
        <ion-button
          class="bq-secondary"
          fill="outline"
          data-sr-focus
          (click)="close($event.target)"
        >
          {{ 'CANCEL' | translate }}
        </ion-button>
        <ion-button
          class="bq-primary main"
          color="accent"
          (click)="close($event.target, true)"
        >
          {{ confirm() }}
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

  public constructor() {
    addIcons({ closeOutline });
  }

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
