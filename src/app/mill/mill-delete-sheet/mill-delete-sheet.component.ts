import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { MillDeleteChoice } from '../../../stores/mills/mill-action-runner';
import { countKey } from '../../../stores/mills/mill-card-rules';

/** The role the sheet closes with when one of its answers was chosen. */
export const MILL_DELETE_CHOSEN = 'chosen';

/**
 * Asked before a grinder with brews is deleted (A11): "Used in N brews",
 * with archiving as the main answer and deleting the grinder with its brews
 * as a text button. Closes with the answer, or without one.
 */
@Component({
  selector: 'app-mill-delete-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonTitle,
    IonContent,
  ],
  template: `
    <ion-header>
      <ion-toolbar class="bq-head">
        <ion-buttons slot="start">
          <ion-button
            [attr.aria-label]="'CLOSE' | translate"
            (click)="close($event.target, undefined)"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{
            title().key | translate: title().params
          }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <p class="bq-measure">{{ text().key | translate: text().params }}</p>
      <div class="bq-btnline">
        <ion-button
          class="bq-primary"
          color="accent"
          (click)="close($event.target, 'archive')"
        >
          {{ 'MILL_DELETE_SHEET_ARCHIVE' | translate }}
        </ion-button>
        <ion-button
          class="bq-text"
          fill="clear"
          (click)="close($event.target, 'delete')"
        >
          {{ remove().key | translate: remove().params }}
        </ion-button>
      </div>
    </ion-content>
  `,
})
export class MillDeleteSheetComponent {
  /** The brews deleting the grinder takes along; set through componentProps. */
  public readonly brews = input.required<number>();

  protected readonly title = computed(() =>
    countKey('MILL_DELETE_SHEET_TITLE', this.brews()),
  );
  protected readonly text = computed(() =>
    countKey('MILL_DELETE_SHEET_TEXT', this.brews()),
  );
  protected readonly remove = computed(() =>
    countKey('MILL_DELETE_SHEET_DELETE', this.brews()),
  );

  public constructor() {
    addIcons({ closeOutline });
  }

  protected async close(
    from: EventTarget | null,
    choice: MillDeleteChoice,
  ): Promise<void> {
    const modal = (from as HTMLElement | null)?.closest('ion-modal');
    await modal?.dismiss(choice, choice ? MILL_DELETE_CHOSEN : 'cancel');
  }
}
