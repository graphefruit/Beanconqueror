import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonContent, IonIcon, IonModalToken } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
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
    SheetEdgeComponent,
    SheetHeadComponent,
    TranslatePipe,
    IonIcon,
    IonContent,
  ],
  styleUrl: './machine-disconnect-sheet.component.scss',
  template: `
    <app-sheet-head
      [title]="
        'PREPARATION_MACHINE_DISCONNECT_TITLE' | translate: { name: name() }
      "
      (closed)="answer()"
    />
    <ion-content>
      <app-sheet-edge />
      <ul>
        @for (key of lines(); track key) {
          <li>
            <ion-icon name="checkmark-outline" aria-hidden="true" />
            <span>{{ key | translate }}</span>
          </li>
        }
      </ul>
      <div class="keys">
        <button
          type="button"
          class="bq-outline-pill bq-outline-pill-key"
          (click)="answer('disconnect')"
        >
          {{ 'DISCONNECT' | translate }}
        </button>
        <button
          type="button"
          class="bq-outline-pill bq-outline-pill-key forget"
          aria-describedby="machine-forget-hint"
          (click)="answer('forget')"
        >
          {{ 'PREPARATION_MACHINE_FORGET' | translate }}
        </button>
      </div>
      <p class="aside" id="machine-forget-hint">
        {{ forgetHint() | translate }}
      </p>
    </ion-content>
  `,
})
export class MachineDisconnectSheetComponent {
  private readonly hostModal = inject(IonModalToken, { optional: true });

  public readonly name = input.required<string>();
  public readonly link = input.required<Link>();
  /** The app stops its shots; the lag for that is kept in any case. */
  public readonly hasLag = input(false);

  private readonly bluetooth = computed(() => this.link() === 'bluetooth');
  protected readonly lines = computed(() =>
    this.bluetooth()
      ? [
          'MACHINE_PAGE.STOPS_CONNECTING',
          'PREPARATION_MACHINE_DISCONNECT_KEEPS_ID',
          'PREPARATION_MACHINE_DISCONNECT_KEEPS_BREWS',
        ]
      : [
          'MACHINE_PAGE.STOPS_ASKING',
          this.hasLag()
            ? 'PREPARATION_MACHINE_DISCONNECT_KEEPS_ADDRESS'
            : 'MACHINE_PAGE.DISCONNECT_KEEPS_ADDRESS_ALONE',
          'PREPARATION_MACHINE_DISCONNECT_KEEPS_BREWS',
        ],
  );
  protected readonly forgetHint = computed(() =>
    this.bluetooth()
      ? 'PREPARATION_MACHINE_FORGET_HINT_ID'
      : this.hasLag()
        ? 'MACHINE_PAGE.FORGET_HINT_KEEPS_LAG'
        : 'PREPARATION_MACHINE_FORGET_HINT_ADDRESS',
  );

  public constructor() {
    addIcons({ checkmarkOutline });
  }

  protected answer(answer?: DisconnectAnswer): void {
    void closeMachineSheet(this.hostModal, answer);
  }
}
