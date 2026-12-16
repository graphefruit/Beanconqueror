import { DecimalPipe } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';

import {
  IonBadge,
  IonCard,
  IonIcon,
  IonItem,
  IonLabel,
  IonRange,
  IonTextarea,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { informationOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import { Chart, ChartConfiguration } from 'chart.js';
import { debounceTime, distinctUntilChanged, map } from 'rxjs/operators';

import { RangeNameDirective } from '../../directive/range-name.directive';
import { TooltipDirective } from '../../directive/tooltip.directive';
import { ICupping } from '../../interfaces/cupping/iCupping';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import {
  completeCupping,
  CUPPING_VALUES,
  cuppingChartValues,
  cuppingScore,
  CuppingValue,
} from '../../stores/cupping/cupping-rules';

/** The radar chart follows the sliders once they rest for this long. */
const CHART_DEBOUNCE_MS = 1000;

@Component({
  selector: 'cupping-radar',
  templateUrl: './cupping-radar.component.html',
  styleUrls: ['./cupping-radar.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TooltipDirective,
    FormsModule,
    DecimalPipe,
    TranslatePipe,
    IonCard,
    IonIcon,
    IonItem,
    IonLabel,
    IonBadge,
    IonRange,
    RangeNameDirective,
    IonTextarea,
  ],
})
export class CuppingRadarComponent {
  private readonly uiBrewHelper = inject(UIBrewHelper);

  public readonly cupping = input.required<ICupping>();
  /** Only the diagram, the values and the note, as the details show them. */
  public readonly readonly = input(false);
  /** The cupping with a changed value or note. */
  public readonly cuppingChange = output<ICupping>();

  protected readonly values = linkedSignal(() =>
    completeCupping(this.cupping()),
  );
  protected readonly score = computed(() => cuppingScore(this.values()));
  protected readonly fields = CUPPING_VALUES.map((key) => {
    const label = `CUPPING_SCORE_${key.toUpperCase()}`;
    return { key, label, tooltip: `${label}_TOOLTIP` };
  });

  private readonly canvas =
    viewChild.required<ElementRef<HTMLCanvasElement>>('cuppingChart');
  private chart: Chart<'radar'> | undefined;

  constructor() {
    addIcons({ informationOutline });
    // Before the values complete on destroy, which flushes the debounce.
    inject(DestroyRef).onDestroy(() => {
      this.chart?.destroy();
      this.chart = undefined;
    });
    afterNextRender(() => {
      this.chart = new Chart(
        this.canvas().nativeElement,
        // The helper's config carries options of older Chart.js versions.
        this.uiBrewHelper.getCuppingChartData(
          this.values(),
        ) as unknown as ChartConfiguration<'radar'>,
      );
    });
    toObservable(this.values)
      .pipe(
        map(cuppingChartValues),
        distinctUntilChanged((a, b) => a.join() === b.join()),
        // Also once for the first values: the card has no width yet when the chart is first
        // drawn, and Chart.js applies the resize it held back during that animation only
        // with the next update.
        debounceTime(CHART_DEBOUNCE_MS),
        takeUntilDestroyed(),
      )
      .subscribe((data) => {
        if (this.chart) {
          this.chart.data.datasets[0].data = data;
          this.chart.update();
        }
      });
  }

  protected setValue(key: CuppingValue, value: number): void {
    this.change({ ...this.values(), [key]: value });
  }

  protected setNotes(notes: string): void {
    this.change({ ...this.values(), notes });
  }

  private change(cupping: ICupping): void {
    this.values.set(cupping);
    this.cuppingChange.emit(cupping);
  }
}
