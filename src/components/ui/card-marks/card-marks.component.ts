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

import { TranslatePipe } from '@ngx-translate/core';

import { StarTextComponent } from './star-text.component';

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
  imports: [StarTextComponent],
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
  `,
  template: `<!-- prettier-ignore -->
    <app-star-text aria-hidden="true" [text]="rating().shown"/><span
      class="visually-hidden"
      >{{ rating().label }} {{ rating().spoken }}</span
    >`,
})
export class CardRatingComponent {
  public readonly rating = input.required<CardRating>();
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
    /* 4 more beside the rating, so the heart never reads as part of it, and 8 off the
       arrow. */
    :host {
      display: inline-grid;
      place-items: center;
      margin-inline: var(--bq-space-1) var(--bq-space-2);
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

/** A state of a bean that its card and its details name with a sign. */
export type CardSignKind = 'frozen' | 'thawed' | 'selfRoasted';

const SIGNS: Readonly<
  Record<CardSignKind, { readonly icon: string; readonly word: string }>
> = {
  frozen: { icon: 'beanconqueror-nodo-snowflake', word: 'FROZEN_BEANS' },
  thawed: { icon: 'beanconqueror-iconoven-thaw', word: 'BEAN_CARD_THAWED' },
  selfRoasted: { icon: 'beanconqueror-nodo-flame', word: 'A11Y.SELF_ROASTED' },
};

/**
 * The sign of a state of a bean with its word. Without `word` it is the sign alone, for a
 * line that goes on with the word itself.
 */
@Component({
  selector: 'app-card-sign',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  // The widths of a line with signs are worked out from these (subline-measure.ts).
  styles: `
    ion-icon {
      margin-inline-end: 0.25em;
      font-size: 1.15em;
      vertical-align: -0.16em;
      color: var(--bq-brass);
    }

    .frozen {
      color: var(--bq-ice);
    }
  `,
  template: `<!-- prettier-ignore -->
    <ion-icon [class.frozen]="kind() === 'frozen'" [name]="sign().icon" aria-hidden="true" />
    @if (word()) {
      <span>{{ sign().word | translate }}</span>
    }`,
})
export class CardSignComponent {
  public readonly kind = input.required<CardSignKind>();
  public readonly word = input(true);

  protected readonly sign = computed(() => SIGNS[this.kind()]);
}

/**
 * The heart of a brew or bean in the head of its card and its details: a toggle
 * named `label`, filled while `on`. 22 seen in the line of the title, a tap of 44
 * over its button around it.
 */
@Component({
  selector: 'app-card-heart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styles: `
    :host {
      --symbol: min(1.375rem, 32px);

      display: contents;
    }

    .heart {
      position: relative;
      display: inline-grid;
      place-items: center;
      width: var(--bq-touch-target);
      height: var(--bq-touch-target);
      /* No higher than the line it stands in. */
      margin-block: calc((var(--bq-space-6) - var(--bq-touch-target)) / 2);
      /* A head may set the symbol in line with its edge. */
      margin-inline-end: calc(
        var(--bq-heart-to-edge, 0) * (var(--symbol) - var(--bq-touch-target)) /
          2
      );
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
      font-size: var(--symbol);
      color: inherit;
    }

    .off {
      color: var(--bq-text-primary);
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
      <ion-icon
        [class.off]="!on()"
        [name]="on() ? 'heart' : 'heart-outline'"
        aria-hidden="true"
      />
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
