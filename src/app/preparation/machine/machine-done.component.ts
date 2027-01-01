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
  checkmarkCircleOutline,
  optionsOutline,
  settingsOutline,
  warningOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BusyMarkComponent } from '../../../components/ui/busy-mark/busy-mark.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { SentenceComponent } from '../../../components/ui/sentence/sentence.component';
import { Sentence } from '../../../interfaces/i18n/sentence';
import { MachineSettingsChoice } from '../../../stores/preparations/machine-rules';
import {
  firmwareState,
  SanremoFirmware,
} from '../../../stores/sanremo/sanremo-machine-rules';
import { SanremoFirmwareComponent } from './sanremo/sanremo-firmware.component';

/** How it went, in the card on top of the last step. */
export interface ConnectedText {
  readonly title: string;
  readonly text: string;
  readonly sign: 'done' | 'warning' | 'busy';
}

/** Something the machine reports: a number, or a word for it. */
export interface ReportRow {
  readonly key: string;
  readonly value: Sentence;
  /** The key of a line below; empty for one that only keeps its room. */
  readonly hint?: string;
}

/** What the card of the firmware of a Sanremo YOU shows; it still asks without `isDetected`. */
export interface FirmwareQuestion {
  readonly choice: SanremoFirmware;
  readonly isDetected?: boolean;
  readonly isAsking: boolean;
  readonly standardLine: string;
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
  host: { '[class.large-text]': 'largeText()' },
  imports: [
    TranslatePipe,
    IonIcon,
    IonToggle,
    BusyMarkComponent,
    DetailGroupComponent,
    SentenceComponent,
    SanremoFirmwareComponent,
  ],
  styleUrl: './machine-done.component.scss',
  template: `
    @let now = said();
    <div class="said" role="status" [class.warn]="now.sign === 'warning'">
      @if (now.sign === 'busy') {
        <app-busy-mark />
      } @else {
        <ion-icon
          aria-hidden="true"
          [name]="
            now.sign === 'warning'
              ? 'warning-outline'
              : 'checkmark-circle-outline'
          "
        />
      }
      <div class="words">
        <h3>{{ now.title }}</h3>
        <p class="hint">{{ now.text }}</p>
      </div>
    </div>
    @if (report(); as rows) {
      <app-detail-group
        rows
        icon="beanconqueror-nodo-gauge"
        [heading]="'MACHINE_CONNECT.TELLS_NOW' | translate"
      >
        @for (row of rows; track row.key) {
          <div class="entry">
            <span class="words">{{ row.key | translate }}</span>
            <span class="value">
              <app-sentence [text]="row.value" />
            </span>
            @if (row.hint) {
              <span class="hint">{{ row.hint | translate }}</span>
            } @else if (row.hint === '') {
              <span class="hint">&nbsp;</span>
            }
          </div>
        }
        @if (isLost()) {
          <div class="part below">
            <button
              type="button"
              class="bq-outline-pill bq-outline-pill-key"
              (click)="retried.emit()"
            >
              {{ 'BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN' | translate }}
            </button>
          </div>
        } @else if (note()) {
          <p class="note below">{{ note() | translate }}</p>
        }
      </app-detail-group>
    }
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
            plain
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
  /** What the machine reports; none where it has not answered at all. */
  public readonly report = input<readonly ReportRow[]>();
  /** The key of a sentence below what it reports. */
  public readonly note = input('');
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

  protected readonly largeText = largeTextOfApp();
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
      checkmarkCircleOutline,
      optionsOutline,
      settingsOutline,
      warningOutline,
    });
  }
}
