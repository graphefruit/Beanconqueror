import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';

import { IonIcon, IonSpinner } from '@ionic/angular';

import { rollsAwayUnderBar } from '../../../components/header/rolling-heads';
import { ButtonHintComponent } from '../../../components/ui/button-hint/button-hint.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { DetailHeadComponent } from '../../../components/ui/detail/detail-head.component';
import { StandingComponent } from '../../../components/ui/standing/standing.component';
import { DeviceConnection } from '../../../stores/settings/device-rules';
import { shownLevel } from '../../settings/group/section-title.component';

/** A button on the head of a device; its text is translated. */
export interface DeviceKey {
  readonly label: string;
  /** What is to be done now, the one red button. */
  readonly isMain?: boolean;
  /** It works already and does nothing more. */
  readonly isBusy?: boolean;
  readonly opensDialog?: boolean;
}

/**
 * The head of the page of a Bluetooth device, whatever it measures: its sign on a ground that is
 * full while connected, an outline else and dashed without a device; the name, how it stands and
 * the buttons for that. The first button is one and the same whatever it does now, so it keeps
 * the focus. What there is to say stands below the buttons, so they do not move. All texts come
 * translated.
 */
@Component({
  selector: 'app-device-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ButtonHintComponent,
    DetailHeadComponent,
    StandingComponent,
    IonIcon,
    IonSpinner,
  ],
  styleUrl: './device-head.component.scss',
  template: `
    <app-detail-head
      keepsLead
      [level]="level()"
      [name]="name()"
      [lines]="[details()]"
    >
      <span bqLead class="tile" [attr.data-state]="state()"
        ><ion-icon aria-hidden="true" [name]="icon()"
      /></span>
      @if (word()) {
        <app-standing bqRating [on]="isConnected()" [word]="word()" />
      }
      <div bqBelow class="keys" [class.large]="large()">
        <button
          type="button"
          class="device-connect bq-outline-pill bq-outline-pill-key"
          [id]="controlId()"
          [class.bq-outline-pill-main]="first().isMain"
          [attr.aria-disabled]="first().isBusy || null"
          [attr.aria-busy]="first().isBusy || null"
          [attr.aria-haspopup]="first().opensDialog ? 'dialog' : null"
          (click)="first().isBusy || firstPressed.emit()"
        >
          @if (first().isBusy) {
            <ion-spinner class="bq-ring" name="crescent" aria-hidden="true" />
          }
          {{ first().label }}
        </button>
        @if (second(); as label) {
          <button
            type="button"
            class="bq-outline-pill bq-outline-pill-key"
            aria-haspopup="dialog"
            (click)="secondPressed.emit()"
          >
            {{ label }}
          </button>
        }
        @if (quiet(); as label) {
          <button
            type="button"
            class="bq-outline-pill bq-outline-pill-key quiet"
            (click)="quietPressed.emit()"
          >
            {{ label }}
          </button>
        }
        @if (hint(); as text) {
          <p>{{ text }}</p>
        }
        @if (firstHint(); as text) {
          <app-button-hint [button]="controlId()" [text]="text" />
        }
      </div>
    </app-detail-head>
  `,
})
export class DeviceHeadComponent {
  public readonly name = input.required<string>();
  /** Below the name, each where there is one: the end of its id, its battery. */
  public readonly details = input<readonly string[]>([]);
  public readonly state = input.required<DeviceConnection>();
  /** How it stands in a word, '' where the name says it. */
  public readonly word = input.required<string>();
  public readonly icon = input.required<string>();
  /** Id of the first button, by which a search hit finds it. */
  public readonly controlId = input.required<string>();
  public readonly first = input.required<DeviceKey>();
  public readonly second = input('');
  /** A third button without a frame that may help, too. */
  public readonly quiet = input('');
  public readonly hint = input('');
  /** What the first button also does; it says that as its description. */
  public readonly firstHint = input('');

  public readonly firstPressed = output();
  public readonly secondPressed = output();
  public readonly quietPressed = output();

  /** For the bar of its page. */
  public readonly rolled = rollsAwayUnderBar(this).rolled;
  public readonly isConnected = computed(() => this.state() === 'connected');
  protected readonly large = largeTextOfApp();
  /** In a pane its name is a heading below the title there. */
  protected readonly level = shownLevel(signal(2));
}
