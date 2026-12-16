import {
  afterRenderEffect,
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
 */
@Component({
  selector: 'app-cell-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #grid class="grid"><ng-content /></div>`,
  styles: `
    .grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr)); /* CELL_TRACKS */
      font-size: var(--bq-type-body);
    }
  `,
})
export class CellGridComponent {
  /** The most columns on a wide screen; 2 keeps pairs of values in their rows. */
  public readonly maxColumns = input(4);
  private readonly cells = contentChildren(CellComponent);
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
        ([cell, text]) => cell.kind() !== 'text' || cell.value() === text,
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
              ...found.map((cell) => [cell, untracked(cell.value)] as const),
            ]),
          );
        }
      },
    });
  }
}
