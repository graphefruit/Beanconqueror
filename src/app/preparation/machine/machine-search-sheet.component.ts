import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  viewChild,
} from '@angular/core';

import { IonContent, IonFooter, IonModalToken } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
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
    SheetHeadComponent,
    TranslatePipe,
    SanremoWifiSearchComponent,
    IonContent,
    IonFooter,
  ],
  styleUrl: './machine-sheet.scss',
  template: `
    <app-sheet-head
      [title]="'SANREMO_MACHINE_FIND' | translate"
      (closed)="answer()"
    />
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

  protected answer(url?: string): void {
    void closeMachineSheet(this.hostModal, url);
  }
}
