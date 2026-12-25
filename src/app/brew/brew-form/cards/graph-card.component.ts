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
import { UnitsLineComponent } from './units-line.component';

/** The curve of the shot with its lines and marks, and the results that the plate has no room for. */
@Component({
  selector: 'app-graph-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewFieldComponent, UnitsLineComponent],
  template: `
    @for (view of views(); track view.key) {
      <p><app-brew-field [view]="view" (told)="told.emit($event)" /></p>
    }
    @if (endsWithUnits()) {
      <app-units-line (told)="told.emit($event)" />
    }
  `,
})
export class GraphCardComponent {
  /** What the session has recorded, so nobody reads the shot a second time. */
  public readonly buffer = input.required<FlowSeriesBuffer>();
  public readonly reference = input<FlowSeriesBuffer | null>(null);
  public readonly marks = input<readonly ChartAnnotation[]>([]);
  public readonly views = input.required<readonly FieldView[]>();
  /** Its last line leads to the units of the amounts. */
  public readonly endsWithUnits = input(false);
  public readonly told = output<Told>();
}
