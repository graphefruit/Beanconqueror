import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  model,
  viewChildren,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { chooseByKey, radioTabStop } from '../radio-keys/radio-keys';

const STARS: readonly number[] = [1, 2, 3, 4, 5];

/**
 * A rating on the scale 5 as five stars, a group of radios named by its
 * label: a tap on a star chooses it, a tap on the chosen one takes the
 * rating back to none; from the keyboard it stays. Tab reaches the chosen star, the arrow keys choose a
 * neighbour.
 */
@Component({
  selector: 'app-star-rating',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <div
      class="stars"
      role="radiogroup"
      [attr.aria-label]="label()"
      [attr.aria-describedby]="describedBy()"
    >
      @for (star of stars; track star) {
        <button
          #star
          type="button"
          role="radio"
          [class.on]="star <= value()"
          [attr.aria-checked]="star === value()"
          [attr.aria-label]="
            'A11Y.RANGE_VALUE_OF_MAX' | translate: { value: star, max: 5 }
          "
          [tabIndex]="star === focusable() ? 0 : -1"
          (click)="choose(star, $event)"
          (keydown)="move($event, $index)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path
              d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"
            />
          </svg>
        </button>
      }
    </div>
  `,
  styles: `
    /* The stars grow with the text. Below its label the first star lines
       up with the text edge, its target reaching over it. */
    :host {
      display: inline-flex;
      margin-inline-start: calc(var(--bq-space-1) * -2.5);
    }

    .stars {
      display: flex;
      flex-wrap: wrap;
    }

    button {
      display: grid;
      place-items: center;
      width: max(var(--bq-touch-target), calc(0.6em + 34px));
      height: max(var(--bq-touch-target), calc(0.6em + 34px));
      padding: 0;
      border: 0;
      border-radius: var(--bq-radius-pill);
      background: none;
      color: var(--bq-border-strong);
      /* A button keeps the browser's small text unless told: the stars grow with the row. */
      font: inherit;
      cursor: pointer;
    }

    button.on {
      color: var(--bq-text-accent);
    }

    button:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: calc(-1 * var(--bq-focus-ring-width));
    }

    svg {
      width: calc(0.6em + 18px);
      height: calc(0.6em + 18px);
      fill: none;
      stroke: currentColor;
      stroke-width: 1.6;
      stroke-linejoin: round;
    }

    button.on svg {
      fill: currentColor;
    }
  `,
})
export class StarRatingComponent {
  /** The name of the group, already translated, e.g. "Rating". */
  public readonly label = input.required<string>();
  /** Id of a text that describes the rating, e.g. where a suggestion comes from. */
  public readonly describedBy = input<string | null>(null);
  /** 0 for none. */
  public readonly value = model(0);

  protected readonly stars = STARS;
  private readonly buttons =
    viewChildren<ElementRef<HTMLButtonElement>>('star');

  /** The star Tab reaches: the chosen one, else the first. */
  protected readonly focusable = computed(() =>
    radioTabStop(STARS, Math.max(1, Math.round(this.value()))),
  );

  /**
   * A tap on the chosen star takes the rating back; Enter or Space on it
   * (a click without a pointer) keeps it, so nothing is cleared unheard.
   */
  protected choose(star: number, event: MouseEvent): void {
    const pointer = event.detail > 0;
    this.value.set(star === this.value() && pointer ? 0 : star);
  }

  protected move(event: KeyboardEvent, at: number): void {
    chooseByKey(
      event,
      at,
      STARS,
      (star) => this.value.set(star),
      this.buttons(),
    );
  }
}
