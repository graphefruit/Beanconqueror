import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * How a device stands, as a word after a full dot (connected) or a ring. The shape says it
 * without a colour, the word says it aloud. A place may ask for a dot of its own size
 * (--standing-lamp).
 */
@Component({
  selector: 'app-standing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.on]': 'on()' },
  template: `
    <span class="lamp" aria-hidden="true"></span>
    <span class="word">{{ word() }}</span>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: calc(var(--bq-space-1) * 1.5);
      max-width: 100%;
      color: var(--bq-text-secondary);
      font-size: var(--bq-type-body);
      font-weight: 400;
      line-height: 1.4;
      overflow-wrap: anywhere;
    }

    :host(.on) {
      color: var(--bq-text-primary);
      font-weight: 600;
    }

    .lamp {
      --lamp: var(--standing-lamp, calc(var(--bq-space-1) * 3.25));
      flex: none;
      align-self: flex-start;
      box-sizing: border-box;
      width: var(--lamp);
      height: var(--lamp);
      /* In the middle of the first line, also where the word wraps. */
      margin-block-start: calc((1lh - var(--lamp)) / 2);
      border: calc(var(--bq-space-1) / 2) solid currentColor;
      border-radius: 50%;
    }

    :host(.on) .lamp {
      background: currentColor;
    }
  `,
})
export class StandingComponent {
  public readonly on = input.required<boolean>();
  /** Translated. */
  public readonly word = input.required<string>();
}
