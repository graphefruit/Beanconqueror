import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { BrewSession } from '../../../brew-session/brew-session';
import type { ChartAnnotation } from '../../../components/brews/graph/brew-chart-port';
import type { FlowSeriesBuffer } from '../../../components/brews/graph/flow-series-buffer';
import type { BrewTarget } from '../../../stores/brews/live-view-rules';
import type { Told } from '../brew-form/told';

/** The brew as it runs, over the form: title, plate, chart and "View". The bar is that of the form. */
@Component({
  selector: 'app-live-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[hidden]': '!open()' },
  template: `
    <button type="button" (click)="closed.emit()">‹</button>
    {{ title() }} {{ session().clock.seconds() }} s
  `,
})
export class LiveViewComponent {
  public readonly session = input.required<BrewSession>();
  /** "Sanremo YOU · P1", else the name of the method. */
  public readonly title = input.required<string>();
  public readonly target = input<BrewTarget | null>(null);
  /** Grams, for the ratio; undefined for a brew without a dose. */
  public readonly dose = input<number>();
  public readonly buffer = input.required<FlowSeriesBuffer>();
  public readonly reference = input<FlowSeriesBuffer | null>(null);
  public readonly marks = input<readonly ChartAnnotation[]>([]);
  /** It is prepared before the start already, so that nothing has to be built then. */
  public readonly open = input(false);
  public readonly closed = output<void>();
  public readonly told = output<Told>();
}
