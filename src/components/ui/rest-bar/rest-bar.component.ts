import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';

/**
 * A share of a whole as a quiet bar of four parts, e.g. how full a cup is on
 * the way to its weight. It is only seen: a number or a word beside it says the
 * same. What lies behind it shows through the gaps, so it stands on a card as
 * well as on the dark head of a screen.
 *
 * It reads its share from `--bq-rest` of its host. `value` sets it; what
 * follows a scale writes it there itself, as a signal for each reading would
 * draw the view anew: `bar.style.setProperty('--bq-rest', '0.42')`. Another
 * colour than brass comes from its place: `--bq-rest-fill`.
 */
@Component({
  selector: 'app-rest-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[style.--bq-rest]': 'value()',
    '[class.large]': 'large()',
    '[class.waiting]': 'waiting()',
  },
  template: `<div class="parts">
    @for (part of parts; track part) {
      <span class="part" [style.--at]="part"><i></i></span>
    }
  </div>`,
  styles: `
    :host {
      display: block;
      height: calc(var(--bq-space-1) * 2);
    }

    :host(.large) {
      height: calc(var(--bq-space-1) * 2.5);
    }

    /* Mirrored as a whole from right to left, so it fills and runs from the
       start of the line. */
    .parts {
      display: flex;
      gap: calc(var(--bq-space-1) * 0.75);
      height: 100%;
      direction: ltr;
    }

    :host-context([dir='rtl']) .parts {
      transform: scaleX(-1);
    }

    .part {
      position: relative;
      flex: 1 1 0;
      overflow: hidden;
      background: var(--bq-track);
    }

    .part:first-child {
      border-start-start-radius: var(--bq-space-1);
      border-end-start-radius: var(--bq-space-1);
    }

    .part:last-child {
      border-start-end-radius: var(--bq-space-1);
      border-end-end-radius: var(--bq-space-1);
    }

    /* Each part fills with its own quarter, none beyond its end. */
    i {
      position: absolute;
      inset: 0;
      background: var(--bq-rest-fill, var(--bq-brass));
      transform: scaleX(clamp(0, var(--bq-rest, 0) * 4 - var(--at), 1));
      transform-origin: 0 50%;
      transition: transform var(--motion-reading) linear;
    }

    /* While something is waited for, a piece as long as a part runs through the
       bar: in each part the same run, seen from there. */
    :host(.waiting) i {
      visibility: hidden;
    }

    :host(.waiting) .part::after {
      content: '';
      position: absolute;
      inset: 0;
      background: var(--bq-rest-fill, var(--bq-brass));
      animation: run var(--motion-waiting) var(--motion-waiting-ease) infinite;
    }

    /* Where less motion is asked for only its room is left: at rest the piece,
       and the empty bar as well, would look like a share. */
    :host-context([data-pref-reduce-motion='true']).waiting {
      visibility: hidden;
    }

    @keyframes run {
      from {
        transform: translateX(calc((-1 - var(--at)) * 100%));
      }
      to {
        transform: translateX(calc((4 - var(--at)) * 100%));
      }
    }

    /* High contrast takes the grounds away. */
    @media (forced-colors: active) {
      .part {
        border: 1px solid CanvasText;
      }

      i,
      :host(.waiting) .part::after {
        forced-color-adjust: none;
        background: CanvasText;
      }
    }
  `,
})
export class RestBarComponent {
  /** From 0 to 1; what is over is full. Left out where the share is written to the host. */
  public readonly value = input<number | undefined>(undefined);
  /**
   * Something is waited for: a part runs through the bar in place of the share. A word says
   * so as well, as the bar is not seen where less motion is asked for.
   */
  public readonly waiting = input(false, { transform: booleanAttribute });
  /** 10 high instead of 8. */
  public readonly large = input(false, { transform: booleanAttribute });

  protected readonly parts = [0, 1, 2, 3];
}
