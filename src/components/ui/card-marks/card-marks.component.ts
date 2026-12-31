import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { heart, heartOutline } from 'ionicons/icons';

/** A rating as the head of a card shows and says it. */
export interface CardRating {
  readonly label: string;
  readonly shown: string;
  readonly spoken: string;
}

/**
 * "★ 4" among the marks at the end of the head of a brew or bean card, said
 * with its label and scale; a card and its preview show it alike.
 */
@Component({
  selector: 'app-card-rating',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    /* 15/600. */
    :host {
      font-family: var(--bq-font-family-digits);
      font-size: 0.9375rem;
      font-weight: 600;
      line-height: var(--bq-leading-caption);
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }

    .star {
      color: var(--bq-brass);
    }
  `,
  template: `<!-- prettier-ignore -->
    <span aria-hidden="true">@if (parts().star) {<span class="star">{{ parts().star }}</span>}{{ parts().rest }}</span
    ><span class="visually-hidden"
      >{{ rating().label }} {{ rating().spoken }}</span
    >`,
})
export class CardRatingComponent {
  public readonly rating = input.required<CardRating>();

  /** The star of "★ 4" apart from the rest, for a colour of its own. */
  protected readonly parts = computed(() => {
    const { shown } = this.rating();
    const star = shown.startsWith('★') ? '★' : '';
    return { star, rest: shown.slice(star.length) };
  });
}

/**
 * The heart of a favourite among the marks of a card, closed or open: only
 * to look at, so a tap meant for the arrow below never hits it. The card says
 * "Favourite" with its name; the toggle is the first button of the opened
 * card (`app-card-actions`).
 */
@Component({
  selector: 'app-card-favourite-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styles: `
    /* 4 more beside the rating, so the heart never reads as part of it. */
    :host {
      display: inline-grid;
      place-items: center;
      margin-inline-start: var(--bq-space-1);
    }

    /* 18 as the trophy, in the colour of the toggle. */
    ion-icon {
      font-size: 1.125rem;
      color: var(--bq-heart);
    }
  `,
  template: `<ion-icon name="heart" aria-hidden="true" />`,
})
export class CardFavouriteMarkComponent {
  public constructor() {
    addIcons({ heart });
  }
}

/** The icon of a sign among the marks: frozen or self-roasted. */
export type CardSignIcon =
  'beanconqueror-nodo-snowflake' | 'beanconqueror-nodo-flame';

/**
 * A sign among the marks of a bean card or detail, the snowflake of a
 * frozen bean or the flame of a self-roasted one: only to look at, as the
 * heart beside it. The card says it with its name; the head of a detail
 * says `said` where its lines do not.
 */
@Component({
  selector: 'app-card-sign',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styles: `
    :host {
      display: inline-grid;
      place-items: center;
      margin-inline-start: var(--bq-space-1);
    }

    /* 18 as the heart, in the second ink, so the heart stays the accent. */
    ion-icon {
      font-size: 1.125rem;
      color: var(--bq-text-secondary);
    }
  `,
  template: `
    <ion-icon [name]="icon()" aria-hidden="true" />
    @if (said()) {
      <span class="visually-hidden">{{ said() }}</span>
    }
  `,
})
export class CardSignComponent {
  public readonly icon = input.required<CardSignIcon>();
  public readonly said = input('');
}

/**
 * The heart at the end of the head of a brew or bean detail: a toggle named
 * `label`, filled while `on`. 28 seen in the line of the marks, a tap of 44
 * from the edge of the card down, into its padding at the end; the arrow
 * keeps 8 below it.
 */
@Component({
  selector: 'app-card-heart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styles: `
    :host {
      display: contents;
    }

    .heart {
      position: relative;
      display: inline-grid;
      place-items: center;
      width: var(--bq-touch-target);
      height: var(--bq-touch-target);
      margin-block: calc(-1 * var(--bq-card-pad))
        calc(
          var(--bq-space-6) + var(--bq-space-1) - var(--bq-touch-target) +
            var(--bq-card-pad)
        );
      /* The symbol fills its button as the text grows, so it takes less of the
         room before it, and from 24 on it keeps off the rating. */
      margin-inline: clamp(
          -1 * var(--bq-space-1),
          1rem - 20px,
          var(--bq-space-1)
        )
        calc(-1 * var(--bq-space-3));
      padding: 0;
      border: 0;
      border-radius: var(--bq-radius-pill);
      background: transparent;
      color: var(--bq-heart);
      cursor: pointer;
      /* The marks let taps through to the card; the heart takes its own. */
      pointer-events: auto;
    }

    /* As the button, over the colour of all icons (app.scss). */
    ion-icon {
      font-size: 1.375rem;
      color: inherit;
    }

    .heart:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
    }
  `,
  template: `
    <button
      type="button"
      class="heart"
      [attr.aria-pressed]="on()"
      [attr.aria-label]="label()"
      (click)="toggled.emit()"
    >
      <ion-icon [name]="on() ? 'heart' : 'heart-outline'" aria-hidden="true" />
    </button>
  `,
})
export class CardHeartComponent {
  public readonly on = input.required<boolean>();
  public readonly label = input.required<string>();
  public readonly toggled = output<void>();

  public constructor() {
    addIcons({ heart, heartOutline });
  }
}
