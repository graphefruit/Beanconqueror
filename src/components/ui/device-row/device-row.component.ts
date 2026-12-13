import {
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
 * One device as a row (V4 12.9): its symbol, its name, below it role and
 * state as words ("Machine · standby"), and at most one button at the end,
 * which moves below the name when it does not fit beside it. A screen
 * reader hears "name, role, state" as one text. All texts come translated.
 */
@Component({
  selector: 'app-device-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  template: `
    <ion-icon class="symbol" [name]="icon()" aria-hidden="true" />
    <span class="text">
      <span class="visually-hidden">{{ said() }}</span>
      <span class="name" aria-hidden="true">{{ name() }}</span>
      <!-- The no-break space ties the separator to the state, so no line ends on it. -->
      <span class="state" aria-hidden="true">
        {{ role() }}
        @if (warn()) {
          ·&nbsp;<span class="warn">
            <ion-icon name="warning-outline" />
            {{ state() }}
          </span>
        } @else {
          ·&nbsp;{{ state() }}
        }
      </span>
    </span>
    @if (action(); as label) {
      <button
        type="button"
        class="act"
        [attr.aria-label]="actionName() || null"
        (click)="act.emit()"
      >
        {{ label }}
      </button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--bq-space-2) var(--bq-space-3);
      min-height: calc(var(--bq-space-12) + var(--bq-space-1));
      padding: var(--bq-space-2) var(--bq-card-pad);
      color: var(--bq-text-primary);
    }

    .symbol {
      flex: none;
      width: var(--bq-space-6);
      height: var(--bq-space-6);
      color: var(--bq-text-primary);
    }

    .text {
      display: flex;
      flex: 1 1 0;
      flex-direction: column;
      gap: var(--bq-text-gap);
      min-width: min(100% - var(--bq-space-6) - var(--bq-space-3), 10em);
    }

    .name {
      font-size: var(--bq-type-body);
      font-weight: 600;
      line-height: var(--bq-leading-caption);
      overflow-wrap: break-word;
    }

    .state {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
      overflow-wrap: break-word;
      unicode-bidi: plaintext;
    }

    .warn {
      display: inline-flex;
      align-items: center;
      gap: var(--bq-space-1);
      font-weight: 600;
      color: var(--bq-warn);

      ion-icon {
        flex: none;
        width: 1em;
        height: 1em;
      }
    }

    /* Outline button of the concept: 40 high, the touch target 44 around it. */
    .act {
      position: relative;
      flex: none;
      max-width: 100%;
      min-height: calc(var(--bq-touch-target) - var(--bq-space-1));
      margin-inline-start: auto;
      padding: var(--bq-space-1) var(--bq-space-3);
      border: 1px solid var(--bq-border-strong);
      border-radius: var(--bq-radius-pill);
      background: transparent;
      color: var(--bq-text-primary);
      font: inherit;
      font-size: var(--bq-type-body);
      font-weight: 500;
      line-height: var(--bq-leading-caption);
      cursor: pointer;
    }

    .act::after {
      content: '';
      position: absolute;
      inset-inline: 0;
      top: 50%;
      height: max(var(--bq-touch-target), 100%);
      transform: translateY(-50%);
    }

    .act:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: var(--bq-focus-ring-offset);
    }
  `,
})
export class DeviceRowComponent {
  /** Name of the device, e.g. "Sanremo YOU". */
  public readonly name = input.required<string>();
  /** Its role as a word, e.g. "Machine". */
  public readonly role = input.required<string>();
  /** Its state as a word, e.g. "standby". */
  public readonly state = input.required<string>();
  /** The state is a problem: it shows in the warning colour with a symbol. */
  public readonly warn = input(false);
  public readonly icon = input('beanconqueror-preparation');
  /** The one button at the end of the row, e.g. "Turn on"; none when empty. */
  public readonly action = input('');
  /** Its name for a screen reader, with the device: "Turn on, Sanremo YOU". */
  public readonly actionName = input('');
  /** The button was tapped. */
  public readonly act = output();

  protected readonly said = computed(
    () => `${this.name()}, ${this.role()}, ${this.state()}`,
  );

  public constructor() {
    addIcons({ warningOutline });
  }
}
