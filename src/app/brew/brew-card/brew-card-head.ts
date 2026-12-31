import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { appTextScale } from '../../../classes/angular/text-scale';
import { BrewCardLine } from './brew-card-texts';

/**
 * From 130 % text the compact line wraps between its pieces instead of
 * cutting the quantity off; 130 % measures a hair below 1.3.
 */
export function brewLineWraps(textScale: number): boolean {
  return Math.round(textScale * 100) >= 130;
}

/**
 * The one line of compact below the title of a brew card, "18 g → 37,2 g
 * Getränk", and said after the name of the card. With large text its pieces
 * stack instead of being cut off.
 */
@Component({
  selector: 'app-brew-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.wraps]': 'wraps()' },
  styles: `
    /* 15/600, units and names quieter; one line, cut with "…". */
    :host {
      display: block;
      margin-block-start: calc(var(--bq-space-1) / 2);
      overflow: hidden;
      font-family: var(--bq-font-family-digits);
      font-size: 0.9375rem;
      font-weight: 600;
      line-height: var(--bq-leading-caption);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .unit,
    .joint {
      font-family: var(--bq-font-family-brand);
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

    /* Large text: the line wraps between its pieces. */
    :host(.wraps) {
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

  private readonly textScale = appTextScale();
  protected readonly wraps = computed(() => brewLineWraps(this.textScale()));
}
