import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChildren,
  effect,
  ElementRef,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { CellComponent } from '../cell/cell.component';
import { CELL_TRACKS, cellColumns, cellPlaces } from './cell-grid-layout';

/**
 * Cells (`app-cell`) in columns by the width of the grid and the text size:
 * two on a phone, up to four on a tablet, one at large text. A cell whose
 * label does not fit takes a row of its own.
 *
 * With `box` it holds boxes (`app-cell` with `box`, `.bq-pick.box`), also in
 * components of their own whose host is `display: contents`: as many side by
 * side as fit at the text size, one that does not fit in a row of its own, and
 * those left over share theirs. That is up to the styles alone; nothing is
 * measured.
 */
@Component({
  selector: 'app-cell-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #grid class="grid"><ng-content /></div>`,
  host: {
    '[class.box]': 'box()',
    '[style.--columns]': 'box() ? maxColumns() : null',
  },
  styles: `
    .grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr)); /* CELL_TRACKS */
      font-size: var(--bq-type-body);
    }

    :host(.box) {
      display: block;
    }

    /* A box is at least seven times the text size wide, and at least its share
       of a row of all columns. A pixel less, or rounding might break the row. */
    :host(.box) .grid {
      --share: calc(
        (100% - (var(--columns) - 1) * var(--bq-space-2)) / var(--columns)
      );
      --bq-box-width: max(7em, var(--share) - 1px);
      display: flex;
      flex-wrap: wrap;
      gap: var(--bq-space-2);
    }
  `,
})
export class CellGridComponent {
  /** The most columns on a wide screen; 2 keeps pairs of values in their rows. */
  public readonly maxColumns = input(4);
  /** Holds boxes, see above. */
  public readonly box = input(false, { transform: booleanAttribute });
  private readonly content = contentChildren(CellComponent);
  /** The cells whose places are worked out here. */
  private readonly cells = computed(() => (this.box() ? [] : this.content()));
  private readonly grid = viewChild.required<ElementRef<HTMLElement>>('grid');

  private readonly size = signal({ width: 0, fontSize: 16, screen: 0 });
  /** Cells measured too narrow at the present size, with the text they had. */
  private readonly narrow = signal<ReadonlyMap<CellComponent, string>>(
    new Map(),
  );

  private readonly places = computed(() => {
    const narrow = this.narrow();
    const wide = this.cells().map((cell) => cell.wide() || narrow.has(cell));
    const { width, fontSize, screen } = this.size();
    const count = wide.filter((isWide) => !isWide).length;
    return cellPlaces(
      wide,
      cellColumns(count, width, fontSize, screen, this.maxColumns()),
    );
  });

  public constructor() {
    afterRenderEffect((onCleanup) => {
      if (this.box()) {
        return;
      }
      const grid = this.grid().nativeElement;
      const measure = () => {
        const width = grid.clientWidth;
        const fontSize = parseFloat(getComputedStyle(grid).fontSize);
        const before = untracked(this.size);
        // The height follows the layout; only width and text size change it.
        if (width !== before.width || fontSize !== before.fontSize) {
          // A new size may give a narrow cell room again: measured anew.
          this.narrow.set(new Map());
          this.size.set({ width, fontSize, screen: window.innerWidth });
        }
      };
      // At once, so the first frame does not show one column.
      measure();
      const resize = new ResizeObserver(measure);
      resize.observe(grid);
      onCleanup(() => resize.disconnect());
    });
    // A text changed since it was too narrow may fit again: measured anew.
    effect(() => {
      const narrow = this.narrow();
      const kept = [...narrow].filter(
        ([cell, text]) => !cell.words() || cell.settled() === text,
      );
      if (kept.length < narrow.size) {
        this.narrow.set(new Map(kept));
      }
    });
    effect(() => {
      const places = this.places();
      this.cells().forEach((cell, at) => cell.place.set(places[at]));
    });
    afterRenderEffect({
      read: () => {
        this.places();
        const narrow = this.narrow();
        const found = this.cells().filter(
          (cell, at) =>
            !narrow.has(cell) &&
            this.places()[at].span < CELL_TRACKS &&
            cell.tooNarrow(),
        );
        if (found.length > 0) {
          this.narrow.set(
            new Map([
              ...narrow,
              ...found.map((cell) => [cell, untracked(cell.settled)] as const),
            ]),
          );
        }
      },
    });
  }
}
