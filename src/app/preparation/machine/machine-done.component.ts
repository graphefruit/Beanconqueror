import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon, IonToggle } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  bluetoothOutline,
  optionsOutline,
  settingsOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BusyMarkComponent } from '../../../components/ui/busy-mark/busy-mark.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { MachineSettingsChoice } from '../../../stores/preparations/machine-rules';
import {
  firmwareState,
  SanremoFirmware,
} from '../../../stores/sanremo/sanremo-machine-rules';
import {
  ConnectedCardComponent,
  ConnectedText,
} from '../../equipment/connected-card.component';
import {
  ReportedValuesComponent,
  ReportRow,
} from '../../equipment/reported-values.component';
import { SanremoFirmwareComponent } from './sanremo/sanremo-firmware.component';

/** What the card of the firmware of a Sanremo YOU shows; it still asks without `isDetected`. */
export interface FirmwareQuestion {
  readonly choice: SanremoFirmware;
  readonly isDetected?: boolean;
  readonly isAsking: boolean;
  readonly standardLine: string;
}

/** What may stand in the cards while the step is open: the highest has its room from the start. */
export interface DoneRooms {
  readonly said: readonly ConnectedText[];
  readonly report: readonly ReportRow[];
  readonly note: string;
}

const SETTINGS: readonly {
  key: keyof MachineSettingsChoice;
  label: string;
  hint?: string;
}[] = [
  { key: 'wakeLock', label: 'PREPARATION_MACHINE_WAKE_LOCK' },
  {
    key: 'stayConnected',
    label: 'SMART_SCALE_STAY_CONNECTED_ON_APP_MINIMIZE',
    hint: 'MACHINE_CONNECT.SCALE_HINT',
  },
  { key: 'stopOnNoWeightChange', label: 'PREPARATION_MACHINE_STOP_NO_WEIGHT' },
];

/**
 * The last step of the wizard: how it went, what the machine reports now, by
 * which the user sees that it is the right one, the firmware of a Sanremo YOU
 * and what to turn on for it. It only shows; the wizard stores it at "Done".
 */
@Component({
  selector: 'app-machine-done',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    IonIcon,
    IonToggle,
    BusyMarkComponent,
    ConnectedCardComponent,
    DetailGroupComponent,
    ReportedValuesComponent,
    SanremoFirmwareComponent,
  ],
  styleUrl: './machine-done.component.scss',
  template: `
    @let room = rooms();
    <div class="places">
      <app-connected-card [said]="said()" />
      @for (text of room?.said; track $index) {
        <app-connected-card class="room" aria-hidden="true" [said]="text" />
      }
    </div>
    @if (report(); as rows) {
      <div class="places">
        <app-reported-values
          [rows]="rows"
          [icon]="
            rows.length ? 'beanconqueror-nodo-gauge' : 'bluetooth-outline'
          "
          [heading]="
            rows.length
              ? 'MACHINE_CONNECT.TELLS_NOW'
              : 'PREPARATION_MACHINE_CONNECTION'
          "
          [note]="isLost() ? '' : note()"
        >
          @if (isLost()) {
            <ng-container
              [ngTemplateOutlet]="wayBack"
              [ngTemplateOutletContext]="{ $implicit: rows.length > 0 }"
            />
          }
        </app-reported-values>
        @if (room) {
          <app-reported-values
            class="room"
            aria-hidden="true"
            [rows]="room.report"
            [note]="room.note"
          />
          <app-reported-values
            class="room"
            aria-hidden="true"
            [rows]="room.report"
          >
            <ng-container
              [ngTemplateOutlet]="wayBack"
              [ngTemplateOutletContext]="{ $implicit: true }"
            />
          </app-reported-values>
        }
      </div>
    }
    <ng-template #wayBack let-isBelowRows>
      <div class="part" [class.below]="isBelowRows">
        <button
          type="button"
          class="bq-outline-pill bq-outline-pill-key"
          (click)="retried.emit()"
        >
          {{ 'BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN' | translate }}
        </button>
      </div>
      <!-- It takes the room that the longer sentence of a connected machine leaves at large text. -->
      @if (large()) {
        <p class="note below">{{ 'MACHINE_CONNECT.LOST_HINT' | translate }}</p>
      }
    </ng-template>
    @if (firmware(); as asked) {
      <app-detail-group
        rows
        icon="settings-outline"
        [heading]="'SANREMO_MACHINE_FIRMWARE' | translate"
      >
        @if (asked.isDetected === undefined) {
          <div class="busy" role="status">
            <app-busy-mark />
            <span class="words">{{
              'SANREMO_MACHINE_READING' | translate
            }}</span>
          </div>
        } @else {
          <app-sanremo-firmware
            [choice]="asked.choice"
            [state]="firmwareShown()"
            [standardLine]="asked.standardLine"
            [detail]="'SANREMO_MACHINE_SUGGESTED' | translate"
            [checking]="asked.isAsking"
            (chose)="firmwareChosen.emit($event)"
            (recheck)="firmwareAsked.emit()"
          />
          <p class="note below">
            {{ 'SANREMO_MACHINE_FIRMWARE_LATER' | translate }}
          </p>
        }
      </app-detail-group>
    }
    @if (settings(); as choice) {
      <app-detail-group
        rows
        icon="options-outline"
        [heading]="'PREPARATION_MACHINE_TURN_ON_FOR' | translate"
      >
        @for (row of settingRows(); track row.key) {
          <div class="entry switch">
            <ion-toggle
              labelPlacement="start"
              [attr.alignment]="row.hint ? 'start' : 'center'"
              justify="space-between"
              [checked]="row.on"
              (ionChange)="
                switched.emit({ key: row.key, on: $event.detail.checked })
              "
            >
              <span class="name">{{ row.label | translate }}</span>
              @if (row.hint) {
                <span class="hint">{{ row.hint | translate }}</span>
              }
            </ion-toggle>
          </div>
        }
        <p class="note below">
          {{ 'PREPARATION_MACHINE_ALL_METHODS' | translate }}
        </p>
      </app-detail-group>
    }
  `,
})
export class MachineDoneComponent {
  public readonly said = input.required<ConnectedText>();
  /**
   * What the machine reports; empty where it is connected without that, none
   * where it has not answered at all.
   */
  public readonly report = input<readonly ReportRow[]>();
  /** The key of a sentence below what it reports. */
  public readonly note = input('');
  /** Of a machine whose connection goes on while the step is open. */
  public readonly rooms = input<DoneRooms>();
  public readonly isLost = input(false);
  /** Of a Sanremo YOU only. */
  public readonly firmware = input<FirmwareQuestion>();
  /** None for a machine whose shots are only imported. */
  public readonly settings = input<MachineSettingsChoice>();
  public readonly retried = output();
  public readonly firmwareChosen = output<SanremoFirmware>();
  public readonly firmwareAsked = output();
  public readonly switched = output<{
    key: keyof MachineSettingsChoice;
    on: boolean;
  }>();

  protected readonly large = largeTextOfApp();
  protected readonly firmwareShown = computed(() =>
    firmwareState(this.firmware().choice, !!this.firmware().isDetected),
  );
  // Without a scale there is nothing that could stay connected.
  protected readonly settingRows = computed(() =>
    SETTINGS.map((row) => ({ ...row, on: this.settings()?.[row.key] })).filter(
      ({ on }) => on !== undefined,
    ),
  );

  public constructor() {
    addIcons({
      bluetoothOutline,
      optionsOutline,
      settingsOutline,
    });
  }
}
