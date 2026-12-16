import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChildren,
  effect,
  ElementRef,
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
  private readonly cells = contentChildren(CellComponent);
  private readonly grid = viewChild.required<ElementRef<HTMLElement>>('grid');

  private readonly size = signal({ width: 0, fontSize: 16, screen: 0 });
  /** Cells measured too narrow at the present size. */
  private readonly narrow = signal<ReadonlySet<CellComponent>>(new Set());

  private readonly places = computed(() => {
    const narrow = this.narrow();
    const wide = this.cells().map((cell) => cell.wide() || narrow.has(cell));
    const { width, fontSize, screen } = this.size();
    const count = wide.filter((isWide) => !isWide).length;
    return cellPlaces(wide, cellColumns(count, width, fontSize, screen));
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
          this.narrow.set(new Set());
          this.size.set({ width, fontSize, screen: window.innerWidth });
        }
      };
      // At once, so the first frame does not show one column.
      measure();
      const resize = new ResizeObserver(measure);
      resize.observe(grid);
      onCleanup(() => resize.disconnect());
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
          this.narrow.set(new Set([...narrow, ...found]));
        }
      },
    });
  }
}
