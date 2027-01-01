import { NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronBackOutline,
  chevronForwardOutline,
  optionsOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import type { BrewSession } from '../../../brew-session/brew-session';
import { afterFrame } from '../../../classes/angular/after-frame';
import { keptView } from '../../../classes/angular/kept-view';
import { liveViewport } from '../../../components/brews/brew-brewing-graph/live-series-state';
import type { ChartAnnotation } from '../../../components/brews/graph/brew-chart-port';
import type { FlowSeriesBuffer } from '../../../components/brews/graph/flow-series-buffer';
import type { GraphCurve } from '../../../components/brews/graph/graph-curves';
import type { ChartMethod } from '../../../components/brews/live/live-chart/live-axis-settings';
import type { SwitchedLines } from '../../../components/brews/live/live-chart/live-chart-rules';
import { LiveChartComponent } from '../../../components/brews/live/live-chart/live-chart.component';
import { LivePlateComponent } from '../../../components/brews/live/live-plate/live-plate.component';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { appText } from '../../../services/i18n/app-language';
import type { SenderNames } from '../../../stores/brews/device-line-rules';
import type { DeviceWarning } from '../../../stores/brews/device-warning-rules';
import {
  chartSuppliers,
  type BrewTarget,
  type LivePlate,
} from '../../../stores/brews/live-view-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { CAMERA_PLACE } from '../brew-flow/camera-place';
import type { Told } from '../brew-form/told';
import type { LiveParts } from './live-parts';
import { roomForValues } from './plate-room';

/** A phone that lies on its side, where the chart stands beside the numbers. */
const ON_ITS_SIDE = '(orientation: landscape) and (max-height: 500px)';

/**
 * The brew as it runs, over the form: its title, the numbers and below them the chart. It is
 * there before the brew already, so that the start has nothing left to build, and to choose a
 * curve to brew against. The bar below it is that of the form.
 *
 * It follows readings and clock itself, past every signal. Closed it takes in what is changed
 * until the brew begins; where it rests nothing reaches it.
 */
@Component({
  selector: 'app-live-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HeaderButtonComponent,
    HeaderComponent,
    IonIcon,
    LiveChartComponent,
    LivePlateComponent,
    NgTemplateOutlet,
    TranslatePipe,
  ],
  templateUrl: './live-view.component.html',
  styleUrl: './live-view.component.scss',
  host: {
    role: 'region',
    '[class]': 'parts()',
    '[class.open]': 'open()',
    '[attr.aria-label]': 'name()',
    '[inert]': '!open()',
  },
})
export class LiveViewComponent {
  private readonly settings = inject(SettingsStore).settings;
  private readonly text = appText();

  public readonly session = input.required<BrewSession>();
  /** "Sanremo YOU · P1", else the name of the method. */
  public readonly title = input.required<string>();
  public readonly parts = input<LiveParts>('both');
  /** Where each value stands; the plate finds out how many have room, see `room`. */
  public readonly layout = input.required<LivePlate>();
  public readonly method = input<ChartMethod>();
  public readonly target = input<BrewTarget | null>(null);
  /** Grams, for the ratio; undefined for a brew without a dose. */
  public readonly dose = input<number>();
  /** Grams of the shot once it is over, undefined where nobody has weighed it. */
  public readonly result = input<number>();
  /** Who sends the values. */
  public readonly names = input<SenderNames>({});
  public readonly warnings = input<readonly DeviceWarning[]>([]);
  public readonly buffer = input.required<FlowSeriesBuffer>();
  public readonly reference = input<FlowSeriesBuffer | null>(null);
  public readonly marks = input<readonly ChartAnnotation[]>([]);
  /** The lines of the chart that somebody has switched on or off. */
  public readonly switched = model<SwitchedLines>(new Map());
  /** All its lines, as the chart tells them: the names of the values have their colours. */
  public readonly curves = model<readonly GraphCurve[]>([]);
  /** Beside the chart. */
  public readonly camera = input(false);
  public readonly open = input(false);
  /** Nobody sees it, and there is no start to be ready for. */
  public readonly rests = input(false);
  public readonly closed = output<void>();
  public readonly told = output<Told>();
  /** How many of the smaller values find room. */
  public readonly room = output<number>();

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly plate = viewChild(LivePlateComponent);
  private readonly chart = viewChild(LiveChartComponent);

  private readonly isLaidOut = signal(false);
  /** It comes one task after the rest, so that neither holds the form up below which they lie. */
  protected readonly hasChart = computed(
    () => this.parts() !== 'clock' && (this.isLaidOut() || this.open()),
  );
  protected readonly name = computed(() => this.text('LIVE.LIVE_VIEW'));
  protected readonly cameraPlace = CAMERA_PLACE;

  protected readonly state = this.shown(() => this.session().state());
  protected readonly sources = this.shown(() => this.session().sources());
  protected readonly offers = this.shown(() => this.session().offers());
  protected readonly suppliers = this.shown(() =>
    chartSuppliers(this.state().phase, this.sources()),
  );
  protected readonly viewport = this.shown(() => {
    const { clock, hasData } = this.session();
    return liveViewport({
      graphTime: this.settings().graph_time,
      style: this.method()?.style_type,
      maximized: true,
      timerRunning: clock.status().running,
      hasSamples: hasData(),
      timerSec: clock.seconds(),
    });
  });
  /** Later it would have to be drawn into a chart that somebody reads. */
  protected readonly asksForReference = computed(
    () => this.state().phase === 'before' && this.reference() === null,
  );

  public constructor() {
    addIcons({ chevronBackOutline, chevronForwardOutline, optionsOutline });
    afterFrame(() => this.isLaidOut.set(true), inject(DestroyRef));
    this.followPlace();
    this.followBrew();
    // Once it is rendered, as the chart has no lines before it has its inputs.
    afterRenderEffect(() => this.curves.set(this.chart()?.curves() ?? []));
  }

  private shown<T>(build: () => T) {
    return keptView(build, () => this.rests());
  }

  private followBrew(): void {
    effect((onCleanup) => {
      const { readings, clock } = this.session();
      const plate = this.plate();
      if (plate && this.open()) {
        const following = readings.changes$.subscribe((reading) =>
          plate.write(reading),
        );
        following.add(clock.ticks$.subscribe((time) => plate.writeTime(time)));
        onCleanup(() => following.unsubscribe());
      }
    });
    // As it comes into sight, and where the time is another one without a tick.
    afterRenderEffect(() => {
      const { state, clock, readings } = this.session();
      const plate = this.plate();
      state();
      clock.seconds();
      if (this.open()) {
        untracked(() => plate?.show(readings.latest(), clock.now()));
      }
    });
  }

  /** Width and text size both change the size of the plate, and turning the phone does. */
  private followPlace(): void {
    afterRenderEffect((onCleanup) => {
      const panel = this.panel()?.nativeElement;
      if (!panel) {
        return;
      }
      const sizes = new ResizeObserver(([{ contentRect }]) =>
        this.room.emit(
          roomForValues({
            isBesideChart: window.matchMedia(ON_ITS_SIDE).matches,
            width: contentRect.width,
            fontSize: parseFloat(getComputedStyle(panel).fontSize),
          }),
        ),
      );
      sizes.observe(panel);
      onCleanup(() => sizes.disconnect());
    });
  }
}
