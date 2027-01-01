import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

/**
 * A share of a whole as a quiet bar of four parts, e.g. how full a cup is on
 * the way to its weight. `parts` makes it one piece for each share given, as the
 * portions of a bag. It is only seen: a number or a word beside it says the same. What lies behind it shows through the gaps, so it stands on a card as
 * well as on the dark head of a screen.
 *
 * It reads its share from `--bq-rest` of its host. `value` sets it; what
 * follows a scale writes it there itself, as a signal for each reading would
 * draw the view anew: `bar.style.setProperty('--bq-rest', '0.42')`. Another
 * colour than brass comes from its `tone`, or from its place: `--bq-rest-fill`.
 */
@Component({
  selector: 'app-rest-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[style.--bq-rest]': 'value()',
    '[class.large]': 'large()',
    '[class.waiting]': 'waiting()',
    '[class.whole]': 'whole()',
    '[class.pieces]': 'parts() !== undefined',
    '[style.--bq-rest-after]': 'goingFrom()',
    '[attr.data-tone]': 'tone()',
  },
  template: `<div class="parts">
    @for (part of shown(); track $index) {
      <span class="part" [style.--at]="$index" [style.flex-grow]="part"
        ><i></i>
        @if (goingFrom() !== null) {
          <span class="going"></span>
        }
      </span>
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

    :host([data-tone='low']) {
      --bq-rest-fill: var(--bq-bar-low);
    }

    :host([data-tone='frozen']) {
      --bq-rest-fill: var(--bq-ice);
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

    /* A piece for each share, apart from the next as things of their own. */
    :host(.pieces) .parts {
      gap: calc(var(--bq-space-1) * 1.5);
    }

    :host(.pieces) .part {
      border-radius: var(--bq-space-1);
    }

    :host(.pieces) i {
      transform: none;
    }

    /* One piece for a share that is compared with others, not read by quarters. */
    :host(.whole) i {
      --share: clamp(0, var(--bq-rest, 0), 1);
      transform: scaleX(var(--share));
      /* Its end stays round: the scale makes the radius as much shorter again. */
      border-radius: calc(var(--bq-space-1) / max(var(--share), 0.01)) /
        var(--bq-space-1);
    }

    /* What goes: hatched from what is left afterwards up to what there is now. */
    .going {
      position: absolute;
      inset-block: 0;
      left: calc(clamp(0, var(--bq-rest-after) * 4 - var(--at), 1) * 100%);
      right: calc((1 - clamp(0, var(--bq-rest, 0) * 4 - var(--at), 1)) * 100%);
      background: repeating-linear-gradient(
        135deg,
        var(--bq-track) 0 calc(var(--bq-space-1) * 0.75),
        transparent 0 calc(var(--bq-space-1) * 1.5)
      );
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

  /** In one piece, beside others it is compared with, e.g. by how often each is used. */
  public readonly whole = input(false, { transform: booleanAttribute });
  /** The shares of the whole, a piece for each, all there. None of them is no piece. */
  public readonly parts = input<readonly number[] | undefined>(undefined);
  /** Nearly empty, or frozen; brass else. */
  public readonly tone = input<'plain' | 'low' | 'frozen'>('plain');
  /**
   * What is left after what is about to happen, on the scale of `value`: the piece that
   * goes is hatched.
   */
  public readonly after = input<number | undefined>(undefined);

  protected readonly shown = computed(
    () =>
      this.parts()?.filter((share) => share > 0) ??
      (this.whole() ? [1] : [1, 1, 1, 1]),
  );
  /** Where the hatched piece begins; null without one. */
  protected readonly goingFrom = computed(() => {
    const [value, after] = [this.value() ?? 0, this.after()];
    return after === undefined || this.parts() || after >= value
      ? null
      : Math.max(0, after);
  });
}
