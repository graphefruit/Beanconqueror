import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonModalToken,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkOutline, closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { MachineLink as Link } from '../../../stores/preparations/preparation-type-rules';
import { closeMachineSheet } from './machine-sheet';

/** Disconnecting keeps address and lag; forgetting drops the address too. */
export type DisconnectAnswer = 'disconnect' | 'forget';

/**
 * "{machine} disconnect?": says what happens and what stays, and offers to
 * disconnect or to forget the machine. Nothing is stored here.
 */
@Component({
  selector: 'app-machine-disconnect-sheet',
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
  styleUrl: './machine-test-sheet.component.scss',
  template: `
    <ion-header>
      <ion-toolbar class="bq-head m-sheet-head">
        <ion-buttons slot="start">
          <ion-button
            [attr.aria-label]="'CLOSE' | translate"
            (click)="answer()"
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
            'PREPARATION_MACHINE_DISCONNECT_TITLE' | translate: { name: name() }
          }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ul>
        @for (key of lines(); track key) {
          <li>
            <ion-icon name="checkmark-outline" aria-hidden="true" />
            <span>{{ key | translate }}</span>
          </li>
        }
      </ul>
      <div class="m-btnrow">
        <button type="button" class="m-outline" (click)="answer('disconnect')">
          {{ 'DISCONNECT' | translate }}
        </button>
        <button type="button" class="m-text" (click)="answer('forget')">
          {{ 'PREPARATION_MACHINE_FORGET' | translate }}
        </button>
      </div>
      <p class="m-intro">{{ forgetHint() | translate }}</p>
    </ion-content>
  `,
})
export class MachineDisconnectSheetComponent {
  private readonly hostModal = inject(IonModalToken, { optional: true });

  public readonly name = input.required<string>();
  public readonly link = input.required<Link>();

  private readonly bluetooth = computed(() => this.link() === 'bluetooth');
  protected readonly lines = computed(() =>
    this.bluetooth()
      ? [
          'PREPARATION_MACHINE_DISCONNECT_CLOSE_BLUETOOTH',
          'PREPARATION_MACHINE_DISCONNECT_KEEPS_ID',
          'PREPARATION_MACHINE_DISCONNECT_KEEPS_BREWS',
        ]
      : [
          'PREPARATION_MACHINE_DISCONNECT_CLOSE_WIFI',
          'PREPARATION_MACHINE_DISCONNECT_KEEPS_ADDRESS',
          'PREPARATION_MACHINE_DISCONNECT_KEEPS_BREWS',
        ],
  );
  protected readonly forgetHint = computed(() =>
    this.bluetooth()
      ? 'PREPARATION_MACHINE_FORGET_HINT_ID'
      : 'PREPARATION_MACHINE_FORGET_HINT_ADDRESS',
  );

  public constructor() {
    addIcons({ closeOutline, checkmarkOutline });
  }

  protected answer(answer?: DisconnectAnswer): void {
    void closeMachineSheet(this.hostModal, answer);
  }
}
