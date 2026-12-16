import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { BrewCardLine, BrewCardValue } from './brew-card-texts';

/**
 * "★ 4" among the marks at the end of the head of a brew card, said with
 * its scale; the card of the list and its preview show it alike.
 */
@Component({
  selector: 'app-brew-rating',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    /* 15/600. */
    :host {
      font-size: 0.9375rem;
      font-weight: 600;
      line-height: var(--bq-leading-caption);
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
  `,
  template: `<!-- prettier-ignore -->
    <span aria-hidden="true">{{ rating().shown }}</span><span
      class="visually-hidden"
      >{{ rating().label }} {{ rating().spoken }}</span
    >`,
})
export class BrewRatingComponent {
  public readonly rating = input.required<BrewCardValue>();
}

/**
 * The one line of compact below the title of a brew card, "18 g → 37,2 g
 * Getränk", and said after the name of the card.
 */
@Component({
  selector: 'app-brew-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    /* 15/600, units and names quieter; one line, cut with "…". */
    :host {
      display: block;
      margin-block-start: calc(var(--bq-space-1) / 2);
      overflow: hidden;
      font-size: 0.9375rem;
      font-weight: 600;
      line-height: var(--bq-leading-caption);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .unit,
    .joint {
      font-size: var(--bq-type-caption);
      font-weight: 400;
      color: var(--bq-text-secondary);
    }

    .word {
      font-size: var(--bq-type-caption);
      font-weight: 400;
      color: var(--bq-text-placeholder);
    }

    /* A narrow card (320 pt at 130 %) leaves out the name of the quantity. */
    @container (width < 15em) {
      .word {
        display: none;
      }
    }

    /* 200 % text: the line wraps between its pieces. */
    :host-context(app-list-row.large-text) {
      white-space: normal;
    }

    .piece {
      white-space: nowrap;
    }
  `,
  template: `<!-- prettier-ignore -->
    <span aria-hidden="true">@for (piece of line().pieces; track $index; let last = $last) {<span class="piece">@for (part of piece.parts; track $index; let first = $first) {@if (!first) {<span class="joint"> → </span>}@if (part.figure; as figure) {<span class="number">{{ figure.number }}</span>@if (figure.unit) {&#160;<span class="unit">{{ figure.unit }}</span>}} @else {<span class="number">{{ part.shown }}</span>}}<span class="word">&#160;{{ piece.word }}</span></span>@if (!last) {<span class="joint"> · </span>}}</span
    ><span class="visually-hidden">, {{ line().spoken }}</span>`,
})
export class BrewLineComponent {
  public readonly line = input.required<BrewCardLine>();
}
