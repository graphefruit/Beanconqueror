import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { ChartAnnotation } from '../../../../components/brews/graph/brew-chart-port';
import type { FlowSeriesBuffer } from '../../../../components/brews/graph/flow-series-buffer';
import type { FieldView } from '../../../../stores/brews/field-view';
import { BrewFieldComponent } from '../fields/brew-field.component';
import type { Told } from '../told';

/** The curve of the shot with its lines and marks, and the results that the plate has no room for. */
@Component({
  selector: 'app-graph-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewFieldComponent],
  template: `
    @for (view of views(); track view.key) {
      <p><app-brew-field [view]="view" (told)="told.emit($event)" /></p>
    }
  `,
})
export class GraphCardComponent {
  /** What the session has recorded, so nobody reads the shot a second time. */
  public readonly buffer = input.required<FlowSeriesBuffer>();
  public readonly reference = input<FlowSeriesBuffer | null>(null);
  public readonly marks = input<readonly ChartAnnotation[]>([]);
  public readonly views = input.required<readonly FieldView[]>();
  public readonly told = output<Told>();
}
