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
  templateUrl: './star-rating.component.html',
  styleUrl: './star-rating.component.scss',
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
