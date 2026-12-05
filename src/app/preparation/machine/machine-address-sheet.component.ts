import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonModalToken,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { DeepReadonly } from '../../../stores/core/read-only';
import { MachineAddressComponent } from './machine-address.component';
import { closeMachineSheet } from './machine-sheet';

/** "Address": the address of the machine, checked before it is taken. Stores nothing. */
@Component({
  selector: 'app-machine-address-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    MachineAddressComponent,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonTitle,
    IonContent,
    IonFooter,
  ],
  styleUrl: './machine-lag-sheet.component.scss',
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
            'PREPARATION_MACHINE_ADDRESS' | translate
          }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <app-machine-address
        [preparation]="preparation()"
        [connection]="preparation().connectedPreparationDevice"
        [address]="preparation().connectedPreparationDevice.url"
        (taken)="answer($event)"
      />
    </ion-content>
    <ion-footer class="m-foot">
      <button
        type="button"
        class="m-primary"
        [attr.aria-disabled]="address().checking()"
        (click)="address().check()"
      >
        {{ 'PREPARATION_MACHINE_CHECK' | translate }}
      </button>
    </ion-footer>
  `,
})
export class MachineAddressSheetComponent {
  private readonly hostModal = inject(IonModalToken, { optional: true });

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();

  protected readonly address = viewChild.required(MachineAddressComponent);

  public constructor() {
    addIcons({ closeOutline });
  }

  protected answer(url?: string): void {
    void closeMachineSheet(this.hostModal, url);
  }
}
