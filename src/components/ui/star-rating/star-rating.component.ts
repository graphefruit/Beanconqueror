import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  model,
  output,
  signal,
  viewChildren,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { star, starHalf, starOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { spokenValueText } from '../../../directive/range-name.directive';
import { arrowStep, radioTabStop } from '../radio-keys/radio-keys';
import { starFill, STARS, steppedRating, tappedRating } from './star-rules';

interface Star {
  readonly place: number;
  readonly fill: 0 | 0.5 | 1;
  readonly isChecked: boolean;
  /** What it stands for; the checked one also for a rating between two stars. */
  readonly rating: number;
  /** That as a screen reader says it, "3.5". */
  readonly said: string;
  /** How many come in before it; null for one that does not come in. */
  readonly after: number | null;
}

/** Texts of the template, which alone can translate, for `announce`. */
interface Words {
  /** "# of 5". */
  readonly ofFive: string;
  readonly none: string;
}

/** In the language of the device, which reads it. */
function saidNumber(rating: number): string {
  return Number.isInteger(rating)
    ? String(rating)
    : spokenValueText(rating, 0.5, '');
}

let nextId = 0;

/**
 * A rating on the scale 5 as five stars, a group of radios named by its
 * label: a tap on a star chooses it, a tap on the chosen one takes the
 * rating back to none; from the keyboard it stays. Tab reaches the chosen
 * star, the arrow keys choose a neighbour.
 *
 * With `half` the second tap on a star gives half of it and the third takes the
 * rating back, and the arrow keys go by halves.
 */
@Component({
  selector: 'app-star-rating',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  host: { '[class.brass]': 'brass()' },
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
  /**
   * In brass, as the form of a brew shows them, the last star at the edge of its place.
   * There a key does what a tap does, as the page says each change (`announce`).
   */
  public readonly brass = input(false, { transform: booleanAttribute });
  /** Half stars are given, too; they are drawn in brass alone. */
  public readonly half = input(false);
  /** What to announce after a change, for the live region of the page. */
  public readonly announce = output<string>();

  protected readonly hintId = `star-rating-${nextId++}-hint`;
  private readonly buttons =
    viewChildren<ElementRef<HTMLButtonElement>>('button');
  /** The last change made here, whose new stars come in one after the other. */
  private readonly given = signal({ from: 0, to: Number.NaN });

  protected readonly stars = computed<readonly Star[]>(() => {
    const value = this.value();
    const { from, to } = this.given();
    const first = Math.max(0, Math.ceil(from)) + 1;
    return STARS.map((place) => {
      const isChecked = place === Math.ceil(value);
      const rating = isChecked ? value : place;
      return {
        place,
        fill: starFill(place, value),
        isChecked,
        rating,
        said: saidNumber(rating),
        after: value === to && place >= first ? place - first : null,
      };
    });
  });
  /** The star Tab reaches: the chosen one, else the first. */
  protected readonly focusable = computed(() =>
    radioTabStop(STARS, Math.ceil(this.value())),
  );
  protected readonly describedFrom = computed(
    () =>
      [this.describedBy(), this.half() ? this.hintId : null]
        .filter((id) => id !== null)
        .join(' ') || null,
  );

  public constructor() {
    addIcons({ star, starHalf, starOutline });
  }

  /**
   * Enter or Space on the chosen star (a click without a pointer) keeps it
   * where the change is not said, so nothing is cleared unheard.
   */
  protected tap(star: Star, event: MouseEvent, words: Words): void {
    const pointer = event.detail > 0;
    if (pointer || this.brass() || !star.isChecked) {
      this.give(tappedRating(star.place, this.value(), this.half()), words);
    }
  }

  protected move(star: Star, event: KeyboardEvent, words: Words): void {
    const step = arrowStep(event);
    if (step === undefined) {
      return;
    }
    event.preventDefault();
    const rating = steppedRating(star.rating, step, this.half());
    this.give(rating, words);
    this.buttons()[Math.ceil(rating) - 1].nativeElement.focus();
  }

  private give(rating: number, { ofFive, none }: Words): void {
    this.given.set({ from: this.value(), to: rating });
    this.value.set(rating);
    this.announce.emit(
      rating > 0 ? ofFive.replace('#', saidNumber(rating)) : none,
    );
  }
}
