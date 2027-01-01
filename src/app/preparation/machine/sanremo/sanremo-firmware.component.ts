import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  checkmarkOutline,
  ellipseOutline,
  warningOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import {
  SanremoFirmware,
  SanremoFirmwareState,
} from '../../../../stores/sanremo/sanremo-machine-rules';

let nextId = 0;

/**
 * The firmware of a Sanremo YOU: Standard or
 * Custom as radios, and below them whether YOUmod has reported. In a card under its heading,
 * on the machine page and in the last step of the wizard.
 */
@Component({
  selector: 'app-sanremo-firmware',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon],
  styleUrl: './sanremo-rows.scss',
  template: `
    <div
      role="radiogroup"
      [attr.aria-label]="'SANREMO_MACHINE_FIRMWARE' | translate"
    >
      <label class="radio">
        <input
          type="radio"
          value="standard"
          [name]="titleId"
          [checked]="choice() === 'standard'"
          (change)="chose.emit('standard')"
        />
        <span class="m-texts">
          <span class="m-plain">{{
            'SANREMO_MACHINE_FIRMWARE_STANDARD' | translate
          }}</span>
          <span class="m-value board">{{ standardLine() }}</span>
        </span>
      </label>
      <label class="radio">
        <input
          type="radio"
          value="custom"
          [name]="titleId"
          [checked]="choice() === 'custom'"
          (change)="chose.emit('custom')"
        />
        <span class="m-texts">
          <span class="m-plain">{{
            'SANREMO_MACHINE_FIRMWARE_CUSTOM' | translate
          }}</span>
          <span class="m-value">{{
            'SANREMO_MACHINE_FIRMWARE_CUSTOM_HINT' | translate
          }}</span>
        </span>
      </label>
      @switch (state()) {
        @case ('detected') {
          <div class="m-state" role="status">
            <ion-icon name="checkmark-outline" aria-hidden="true" />
            <span class="m-texts">
              <span class="m-state-title">{{
                'SANREMO_MACHINE_DETECTED' | translate
              }}</span>
              <!-- The group temperature changes each second: seen, not spoken. -->
              <span class="m-value" aria-live="off">{{ detail() }}</span>
            </span>
          </div>
        }
        @case ('notDetected') {
          @if (waiting(); as why) {
            <div class="m-state">
              <ion-icon name="ellipse-outline" aria-hidden="true" />
              <span class="m-texts">
                <span class="m-state-title">YOUmod</span>
                <span class="m-value">{{ why }}</span>
              </span>
            </div>
          } @else {
            <div class="m-state warn" role="status">
              <ion-icon name="warning-outline" aria-hidden="true" />
              <span class="m-texts">
                <span class="m-state-title">{{
                  'SANREMO_MACHINE_NOT_DETECTED' | translate
                }}</span>
                <span class="m-value">{{
                  'SANREMO_MACHINE_NOT_DETECTED_TEXT' | translate
                }}</span>
                <span>
                  <button
                    type="button"
                    class="bq-outline-pill bq-outline-pill-key"
                    data-machine-focus
                    [attr.aria-disabled]="checking()"
                    (click)="recheck.emit()"
                  >
                    {{ 'SANREMO_MACHINE_CHECK_AGAIN' | translate }}
                  </button>
                </span>
              </span>
            </div>
          }
        }
      }
    </div>
  `,
})
export class SanremoFirmwareComponent {
  public readonly choice = input.required<SanremoFirmware>();
  public readonly state = input.required<SanremoFirmwareState>();
  /** "Firmware von Sanremo · Board 1.41". */
  public readonly standardLine = input.required<string>();
  /** The line under "YOUmod erkannt". */
  public readonly detail = input('');
  /** Why nothing is known of YOUmod yet, in place of the warning. */
  public readonly waiting = input('');
  public readonly checking = input(false);
  public readonly chose = output<SanremoFirmware>();
  public readonly recheck = output<void>();

  protected readonly titleId = `sanremo-firmware-${nextId++}`;

  public constructor() {
    addIcons({ checkmarkOutline, ellipseOutline, warningOutline });
  }
}
