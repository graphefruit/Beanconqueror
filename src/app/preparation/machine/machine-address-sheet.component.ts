import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  viewChild,
} from '@angular/core';

import { IonContent, IonFooter, IonModalToken } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SaveLineComponent } from '../../../components/ui/save-line/save-line.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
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
    SheetEdgeComponent,
    SheetHeadComponent,
    TranslatePipe,
    MachineAddressComponent,
    SaveLineComponent,
    IonContent,
    IonFooter,
  ],
  styleUrl: './machine-sheet.scss',
  template: `
    <app-sheet-head
      [title]="'PREPARATION_MACHINE_ADDRESS' | translate"
      (closed)="answer()"
    />
    <ion-content>
      <app-sheet-edge />
      <app-machine-address
        [preparation]="preparation()"
        [connection]="preparation().connectedPreparationDevice"
        [address]="preparation().connectedPreparationDevice.url"
        (taken)="answer($event.url)"
      />
    </ion-content>
    <ion-footer class="ion-no-border">
      <app-save-line
        detail
        label="PREPARATION_MACHINE_CHECK"
        [busy]="address().checking()"
        (save)="address().check()"
      />
    </ion-footer>
  `,
})
export class MachineAddressSheetComponent {
  private readonly hostModal = inject(IonModalToken, { optional: true });

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();

  protected readonly address = viewChild.required(MachineAddressComponent);

  protected answer(url?: string): void {
    void closeMachineSheet(this.hostModal, url);
  }
}
