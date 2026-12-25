import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { warningOutline } from 'ionicons/icons';

/**
 * One device as a row: its symbol, its name, below it role and
 * state as words ("Machine · standby"), and at most one button at the end,
 * which moves below the name when it does not fit beside it. A screen
 * reader hears "name, role, state" as one text. All texts come translated.
 *
 * With `flush` it stands in the list of a sheet and tells more: a dot before
 * the state, the battery, a line of its own on what the device measures or why
 * it does not count (`note`), and what it reads now at the end:
 * `<span bqValue class="bq-figure">…</span>`, which the sheet writes itself.
 */
@Component({
  selector: 'app-device-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  host: { '[class.flush]': 'flush()' },
  template: `
    <ion-icon class="symbol" [name]="icon()" aria-hidden="true" />
    <span class="text">
      <span class="visually-hidden">{{ said() }}</span>
      <span class="name" aria-hidden="true">{{ name() }}</span>
      <span class="state" aria-hidden="true">
        @if (flush()) {
          @if (role()) {
            <span class="part">{{ role() }}</span><span class="bq-dot"
              >&ngsp;</span
            >
          }
          <span class="part" [class.warn]="warn()">
            @if (warn()) {
              <ion-icon name="warning-outline" />
            } @else if (isOn() !== undefined) {
              <span class="lamp" [class.on]="isOn()"></span>
            }
            {{ state() }}
          </span>
          @if (battery()) {
            <span class="bq-dot">&ngsp;</span
            ><span class="part">{{ battery() }}</span>
          }
        } @else {
          {{ role() }}
          <!-- The no-break space ties the separator to the state, so no line ends on it. -->
          @if (warn()) {
            ·&nbsp;<span class="warn">
              <ion-icon name="warning-outline" />
              {{ state() }}
            </span>
          } @else {
            ·&nbsp;{{ state() }}
          }
        }
      </span>
      @if (note()) {
        <span class="note" aria-hidden="true">{{ note() }}</span>
      }
    </span>
    @if (flush()) {
      <span class="reading"><ng-content select="[bqValue]" /></span>
    }
    @if (action(); as label) {
      <button
        type="button"
        class="act bq-outline-pill"
        [class.bq-outline-pill-key]="flush()"
        [attr.aria-label]="actionName() || null"
        (click)="act.emit()"
      >
        {{ label }}
      </button>
    }
  `,
  styleUrl: './device-row.component.scss',
})
export class DeviceRowComponent {
  /** Name of the device, e.g. "Sanremo YOU". */
  public readonly name = input.required<string>();
  /** Its role as a word, e.g. "Machine"; in a sheet none where the name says it. */
  public readonly role = input.required<string>();
  /** Its state as a word, e.g. "standby". */
  public readonly state = input.required<string>();
  /** The state is a problem: it shows in the warning colour with a symbol. */
  public readonly warn = input(false);
  public readonly icon = input('beanconqueror-preparation');
  /** In the list of a sheet, see above. */
  public readonly flush = input(false, { transform: booleanAttribute });
  /** Whether the device is there: a full dot before its state, else a ring; none for undefined. */
  public readonly isOn = input<boolean | undefined>(undefined);
  /** E.g. "Battery 80%". */
  public readonly battery = input('');
  /** E.g. "Pressure comes from the Xenia"; no warning. */
  public readonly note = input('');
  /** The one button at the end of the row, e.g. "Turn on"; none when empty. */
  public readonly action = input('');
  /** Its name for a screen reader, with the device: "Turn on, Sanremo YOU". */
  public readonly actionName = input('');
  /** The button was tapped. */
  public readonly act = output();

  protected readonly said = computed(() =>
    [this.name(), this.role(), this.state(), this.battery(), this.note()]
      .filter((text) => text !== '')
      .join(', '),
  );

  public constructor() {
    addIcons({ warningOutline });
  }
}
