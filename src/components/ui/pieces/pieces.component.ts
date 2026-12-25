import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Pieces of a line ("Kenia · Kiambu · SL28") that wrap between pieces with
 * no dot at the start or the end of a line: each dot leads its piece, and
 * the dot that starts a line lies left of the box, which clips it. A piece
 * longer than the line wraps inside itself. Screen readers hear a comma
 * between pieces instead of the dot.
 */
@Component({
  selector: 'app-pieces',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      overflow: hidden;
    }

    .lines {
      display: block;
      margin-inline-start: -0.6em;
    }

    .item {
      white-space: nowrap;
    }

    /* The dot and the space after it, as wide as a space and a dot. */
    .dot {
      display: inline-block;
      width: 0.6em;
      text-align: start;
    }

    /* After a lead the pieces and their dots take the look the consumer gives them. */
    .dot,
    .piece:not(.lead) {
      font-weight: var(--bq-pieces-weight, inherit);
      color: var(--bq-pieces-colour, inherit);
    }

    /* From quietFrom on, the pieces and their dots are quieter. */
    .quiet,
    .quiet .piece:not(.lead) {
      color: var(--bq-text-secondary);
    }

    .piece.accent {
      font-weight: 600;
      color: var(--bq-text-accent);
    }

    .piece {
      display: inline-block;
      max-width: calc(100% - 0.6em);
      vertical-align: top;
      white-space: normal;
      overflow-wrap: break-word;
    }
  `,
  template: `
    <!-- prettier-ignore -->
    <span class="lines">@if (lead()) {<span class="item"><span class="dot" aria-hidden="true">·</span><span class="piece lead">{{ lead() }}</span></span>&ngsp;}@for (piece of pieces(); track $index) {<span class="item" [class.quiet]="$index >= quietFrom()"><span class="dot" aria-hidden="true">·</span>@if ($index > 0 || lead()) {<span class="visually-hidden">, </span>}<span class="piece" [class.accent]="$index === accentAt()">{{ piece }}</span></span>&ngsp;}</span>
  `,
})
export class PiecesComponent {
  /** A first piece in the weight and colour of the text around it, e.g. a label. */
  public readonly lead = input('');
  public readonly pieces = input.required<readonly string[]>();
  /** The pieces from this one on are quieter, e.g. the machine after the weights. */
  public readonly quietFrom = input(Infinity);
  /** The piece at this place stands out, e.g. "almost empty". */
  public readonly accentAt = input(-1);
}
