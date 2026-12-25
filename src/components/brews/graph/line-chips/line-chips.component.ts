import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { GraphCurve } from '../graph-curves';

/** A key for each line of a graph, filled while it is shown. */
@Component({
  selector: 'app-line-chips',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (curve of curves(); track curve.key) {
      <button type="button" (click)="toggled.emit(curve.key)">
        {{ curve.key }}
      </button>
    }
  `,
})
export class LineChipsComponent {
  public readonly curves = input.required<readonly GraphCurve[]>();
  /** The `key` of a line. */
  public readonly toggled = output<string>();
}
