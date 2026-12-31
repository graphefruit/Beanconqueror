import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  signal,
} from '@angular/core';

import { rolledDigits } from './digit-roll-rules';

/** A number that was stepped: how it stood, how it stands now, and which way it went. */
export interface DigitStep {
  readonly from: string;
  readonly to: string;
  readonly by: -1 | 1;
}

/** A moment longer than the digits roll (--motion-roll). */
const GONE_AFTER_MS = 200;

/**
 * Rolls the digits of a number that a step has changed, up with + and down with
 * −; the others stand still. It lies over the number in the same grid area, in
 * the same type, and is empty before and after. Meanwhile its place hides the
 * number itself, which may be a field:
 * `app-digit-roll.rolling + input { color: transparent }`.
 */
@Component({
  selector: 'app-digit-roll',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[class.rolling]': 'digits().length > 0',
    '[style.--by]': 'step()?.by',
  },
  template: `@for (digit of digits(); track $index + digit.was + digit.now) {
    <span
      class="digit"
      [class.still]="digit.was === digit.now"
      [class.gone]="digit.now === ''"
    >
      <span class="was" [textContent]="digit.was"></span>
      <span class="now" [textContent]="digit.now"></span>
    </span>
  }`,
  styles: `
    :host {
      display: none;
      grid-area: 1 / 1;
      pointer-events: none;
    }

    /* As wide as the new number. It cuts off what is far above or below, and
       moves nothing around it. */
    :host(.rolling) {
      display: flex;
      justify-content: flex-end;
      width: 0;
      min-width: 100%;
      clip-path: inset(-0.1em -1em);
    }

    .digit {
      position: relative;
      white-space: pre;
    }

    .was,
    .now {
      display: block;
    }

    .was {
      position: absolute;
      inset: 0;
      opacity: 0;
      animation: out var(--motion-roll) var(--motion-roll-ease);
    }

    .now {
      animation: in var(--motion-roll) var(--motion-roll-ease);
    }

    /* What went takes no room: it rolls out before or behind the number, where
       it has stood. */
    .gone {
      width: 0;
    }

    .gone:first-child .was {
      inset-inline: auto 0;
    }

    .gone:last-child .was {
      inset-inline: 0 auto;
    }

    .still .was {
      display: none;
    }

    .still .now {
      animation: none;
    }

    @keyframes out {
      from {
        transform: none;
        opacity: 1;
      }
      to {
        transform: translateY(calc(var(--by) * -0.72em));
        opacity: 0;
      }
    }

    @keyframes in {
      from {
        transform: translateY(calc(var(--by) * 0.72em));
        opacity: 0;
      }
    }
  `,
})
export class DigitRollComponent {
  /** The last step; null before the first one. */
  public readonly step = input<DigitStep | null>(null);
  /** The step whose digits have arrived. */
  private readonly over = signal<DigitStep | null>(null);
  protected readonly digits = computed(() => {
    const step = this.step();
    return step === null || step === this.over()
      ? []
      : rolledDigits(step.from, step.to);
  });

  public constructor() {
    effect((onCleanup) => {
      const step = this.step();
      if (step) {
        const end = setTimeout(() => this.over.set(step), GONE_AFTER_MS);
        onCleanup(() => clearTimeout(end));
      }
    });
  }
}
