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

    .piece {
      display: inline-block;
      max-width: calc(100% - 0.6em);
      vertical-align: top;
      white-space: normal;
      overflow-wrap: break-word;
    }
  `,
  template: `
    <span class="lines">
      @for (piece of pieces(); track $index) {
        <span class="item"
          ><span class="dot" aria-hidden="true">·</span>
          @if ($index > 0) {
            <span class="visually-hidden">, </span>
          }
          <span class="piece">{{ piece }}</span></span
        >&ngsp;
      }
    </span>
  `,
})
export class PiecesComponent {
  public readonly pieces = input.required<readonly string[]>();
}
