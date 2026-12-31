import type { Signal } from '@angular/core';

import type { Observable } from 'rxjs';

import type { Suppliers } from '../../../brew-session/rules/measure-sources';
import type {
  ClockTime,
  TimerStatus,
} from '../../../brew-session/rules/timer-status';
import type { LiveCurve } from '../../../components/brews/brew-brewing-graph/live-series-state';
import type { Box } from '../../../components/brews/graph/brew-chart-port';
import type {
  BrewBarAction,
  BrewBarButtons,
} from '../../../interfaces/brew/brew-bar';
import type {
  LiveReading,
  LiveSource,
} from '../../../stores/brews/live-view-rules';

/** The bar of a brew: its buttons, and what a tap on one does. */
export interface LiveBar {
  readonly buttons: Signal<BrewBarButtons>;
  /** The time on "Done", in whole seconds. */
  readonly clock: Signal<string>;
  /** The weight of the scale is ignored. */
  readonly ignored: Signal<boolean>;
  press(action: BrewBarAction): void;
}

/** The timer of a brew. */
export interface LiveTimer {
  /** Undefined where the brew has none. */
  readonly status: Signal<TimerStatus | undefined>;
  /** The time. It can change a hundred times a second, so it is no signal. */
  now(): ClockTime;
  /** The time is another one: the timer ticked, or was reset or set. */
  readonly ticks$: Observable<void>;
}

/** The first drip, which a tap on its mark in the graph corrects. */
export interface LiveFirstDrip {
  /** Seconds into the brew, 0 until it fell. */
  seconds(): number;
  /** The name of its button; null while the graph has no mark to tap. */
  readonly button: Signal<string | null>;
  /** Where the mark lies in the graph of the live view. */
  readonly locate: () => Box | null;
  correct(tap: Event): void;
}

/** The graph of a brew, drawn once more in the live view from the same readings. */
export interface LiveGraph {
  /** What it shows, in words. */
  readonly label: Signal<string>;
  readonly curves: Signal<readonly LiveCurve[]>;
  toggleCurve(key: string): void;
  chooseReference(): void;
  /** Draws it into the element. What it covers paints nothing until it is closed. */
  show(host: HTMLElement, width: number, height: number): Promise<void>;
  resize(width: number, height: number): void;
  close(): void;
}

/**
 * A brew as the live view shows and works it. Whoever runs the brew provides
 * it, and the view knows nothing else of them.
 */
export interface LiveBrew {
  /** The name of the method. */
  readonly title: Signal<string>;
  readonly bar: LiveBar;
  readonly timer: LiveTimer;
  /** What kind of device delivers each value, and so which values come. */
  readonly suppliers: Signal<Suppliers>;
  /** The names of those devices. */
  readonly sources: Signal<readonly LiveSource[]>;
  /** Connected devices that send nothing, each as the key of its text. */
  readonly faults: Signal<readonly string[]>;
  /** Every value as it comes; a signal would drop all but the last of a moment. */
  readonly readings$: Observable<LiveReading>;
  /** The brew stopped and goes on in the form: it is not about to save itself. */
  readonly stopped$: Observable<void>;
  readonly firstDrip: LiveFirstDrip;
  readonly graph: LiveGraph;
  /** The pressure comes from a sensor that can be set to zero. */
  readonly canZeroPressure: Signal<boolean>;
  /** Sets the pressure sensor to zero. */
  zeroPressure(): void;
}
