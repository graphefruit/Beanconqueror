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
import { closeMachineSheet } from './machine-sheet';
import { SanremoWifiSearchComponent } from './sanremo/sanremo-wifi-search.component';

/**
 * "Find machine" (concept K9, k9-sr-weg): a Sanremo YOU that no longer
 * answers is searched in the Wi-Fi, as in the wizard. Answers the new
 * address; the page changes only that, so the learned lags stay.
 */
@Component({
  selector: 'app-machine-search-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    SanremoWifiSearchComponent,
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
            'SANREMO_MACHINE_FIND' | translate
          }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <app-sanremo-wifi-search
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
        [attr.aria-disabled]="search().busy()"
        (click)="search().act()"
      >
        {{ search().primary() | translate }}
      </button>
    </ion-footer>
  `,
})
export class MachineSearchSheetComponent {
  private readonly hostModal = inject(IonModalToken, { optional: true });

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();

  protected readonly search = viewChild.required(SanremoWifiSearchComponent);

  public constructor() {
    addIcons({ closeOutline });
  }

  protected answer(url?: string): void {
    void closeMachineSheet(this.hostModal, url);
  }
}
