import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { appText } from '../../../services/i18n/app-language';
import {
  zoneLabelLines,
  type ExtractionChartLayout,
} from '../../../stores/brews/extraction-chart-rules';

/**
 * How strong a brew is and how much it has given, in the picture of the brew control chart. Its
 * place says how large it is: without `viewBox` it fills its box, for which it was laid out.
 */
@Component({
  selector: 'app-extraction-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  templateUrl: './extraction-chart.component.html',
  styleUrl: './extraction-chart.component.scss',
})
export class ExtractionChartComponent {
  private readonly text = appText();

  /** Undefined as long as nobody knows how large it can be. */
  public readonly chart = input.required<ExtractionChartLayout | undefined>();
  /** What a screen reader says in the place of the picture. */
  public readonly name = input.required<string>();
  public readonly viewBox = input<string>();

  protected readonly zones = computed(() =>
    (this.chart()?.zones ?? []).map((zone) => ({
      ...zone,
      lines: zoneLabelLines(this.text(zone.key)),
    })),
  );
}
