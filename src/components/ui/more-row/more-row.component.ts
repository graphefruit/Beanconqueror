import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

/**
 * The row that opens what a form keeps folded, "More fields · 4 ⌄": it
 * opens in place, so it carries ⌄ and ⌃ instead of ›, and says whether it
 * is open. The form shows what it folds while `expanded`. Where the folded
 * fields hold values, a summary of them takes the place of the count until they
 * are seen. It reads as a heading within the form; where it is a mere action, the screen
 * sets its font on it, and where it is alone in its card, the inset of the
 * rows around it (--more-row-inset).
 */
@Component({
  selector: 'app-more-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <button
      type="button"
      [attr.aria-expanded]="expanded()"
      [attr.aria-controls]="controls() || null"
      (click)="expanded.set(!expanded())"
    >
      <!-- No space to break at between the label and "· 4" or "·". -->
      <!-- prettier-ignore -->
      <span class="text">{{ label() | translate }}@if (below() && summaryText()) {<span class="visually-hidden">, {{ summaryText() }}</span><span class="below" aria-hidden="true">{{ summary().join(' · ') }}</span>} @else if (summaryText()) {<span class="count">&nbsp;<span aria-hidden="true">·</span><span class="visually-hidden">,</span> {{ summaryText() }}</span>} @else if (count() > 0 && summary().length === 0) {<span class="count">&nbsp;<span aria-hidden="true">·&nbsp;</span>{{ count() }}</span>}</span>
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
      font-size: var(--bq-type-form-head);
      font-weight: 700;
    }

    button {
      display: flex;
      align-items: center;
      gap: var(--bq-space-2);
      width: 100%;
      min-height: var(--bq-space-12);
      /* Room above and below once the label and its summary wrap. */
      padding: var(--bq-space-2) var(--more-row-inset, var(--bq-space-4));
      border: 0;
      background: transparent;
      color: var(--bq-text-primary);
      font: inherit;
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

    /* Text, but never larger than the heading, which stops growing by itself. */
    .count {
      font-size: min(var(--bq-type-body), var(--more-row-summary-max, 24px));
      color: var(--bq-text-secondary);
      font-weight: 400;
    }

    .below {
      display: block;
      /* Typed in by somebody: a word too long for its line breaks with a hyphen. */
      hyphens: auto;
      hyphenate-limit-chars: 16 3 3;
      -webkit-hyphenate-limit-before: 3;
      -webkit-hyphenate-limit-after: 3;
      font-size: var(--bq-type-caption);
      font-weight: 400;
      line-height: 1.35;
      color: var(--bq-text-secondary);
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
  public readonly summary = input<readonly string[]>([]);
  /** The summary stands on lines of its own below the label, also while `expanded`. */
  public readonly below = input(false, { transform: booleanAttribute });
  public readonly expanded = model(false);
  protected readonly summaryText = computed(() =>
    this.expanded() && !this.below() ? '' : this.summary().join(', '),
  );
  /** Id of what it folds, while that is in the page. */
  public readonly controls = input('');
}
