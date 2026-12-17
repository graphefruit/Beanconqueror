import {
  ChangeDetectionStrategy,
  Component,
  input,
  model,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { PiecesComponent } from '../pieces/pieces.component';

/**
 * The row that opens what a form keeps folded, "More fields · 4 ⌄": it
 * opens in place, so it carries ⌄ and ⌃ instead of ›, and says whether it
 * is open. The form shows what it folds while `expanded`. Where the folded
 * fields hold values, a summary of them takes the place of the count.
 */
@Component({
  selector: 'app-more-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PiecesComponent, TranslatePipe],
  template: `
    <button
      type="button"
      [attr.aria-expanded]="expanded()"
      [attr.aria-controls]="controls() || null"
      (click)="expanded.set(!expanded())"
    >
      @if (summary().length > 0) {
        <app-pieces
          class="text"
          [lead]="label() | translate"
          [pieces]="summary()"
        />
      } @else {
        <!-- No space to break at between the label and "· 4". -->
        <!-- prettier-ignore -->
        <span class="text">{{ label() | translate }}@if (count() > 0) {<span class="count">&nbsp;<span aria-hidden="true">·&nbsp;</span>{{ count() }}</span>}</span>
      }
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        @if (expanded()) {
          <path d="M6 15l6-6 6 6" />
        } @else {
          <path d="M6 9l6 6 6-6" />
        }
      </svg>
    </button>
  `,
  styles: `
    :host {
      display: block;
    }

    button {
      display: flex;
      align-items: center;
      gap: var(--bq-space-2);
      width: 100%;
      min-height: var(--bq-space-12);
      /* Room above and below once the label and its summary wrap. */
      padding: var(--bq-space-2) var(--bq-space-4);
      border: 0;
      background: transparent;
      color: var(--bq-text-primary);
      font: inherit;
      font-weight: 600;
      text-align: start;
      cursor: pointer;
    }

    button:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: calc(-1 * var(--bq-focus-ring-width));
      border-radius: var(--bq-radius-tile);
    }

    /* Words break between each other only; "· 4" stays with its word. */
    .text {
      flex: 1 1 auto;
      min-width: 0;
      hyphens: manual;
      overflow-wrap: break-word;
    }

    /* The summary after the label: quiet like the count. */
    app-pieces {
      --bq-pieces-weight: 400;
      --bq-pieces-colour: var(--bq-text-secondary);
    }

    .count {
      color: var(--bq-text-secondary);
      font-weight: 400;
    }

    svg {
      flex: none;
      width: 1.25em;
      height: 1.25em;
      fill: none;
      stroke: var(--bq-text-secondary);
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
})
export class MoreRowComponent {
  /** Translation key, e.g. "More fields". */
  public readonly label = input.required<string>();
  /** How many fields it folds; none shown for 0. */
  public readonly count = input(0);
  /** What the folded fields hold, in place of the count, so nothing stored is hidden unsaid. */
  /** What the folded fields hold, in place of the count, as pieces of a line. */
  public readonly summary = input<readonly string[]>([]);
  public readonly expanded = model(false);
  /** Id of what it folds, while that is in the page. */
  public readonly controls = input('');
}
