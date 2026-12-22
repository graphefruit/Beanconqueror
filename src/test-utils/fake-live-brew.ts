import { signal } from '@angular/core';

import { Subject } from 'rxjs';

import type { LiveBrew } from '../app/brew/brew-flow/live-brew';
import {
  ClockTime,
  NEW_TIMER_STATUS,
  TimerStatus,
} from '../brew-session/rules/timer-status';
import type { LiveCurve } from '../components/brews/brew-brewing-graph/live-series-state';
import type {
  BrewBarAction,
  BrewBarButtons,
  BrewBarStartLabel,
} from '../interfaces/brew/brew-bar';
import type {
  LiveDevices,
  LiveReading,
  LiveSource,
} from '../stores/brews/live-view-rules';

/** An espresso without a device before its start. A test sets what it looks at. */
export class FakeLiveBrew implements LiveBrew {
  public time: ClockTime = { seconds: 0, milliseconds: 0 };
  public firstDripAt = 0;

  public readonly title = signal('Lever');
  public readonly bar = {
    buttons: signal<BrewBarButtons>({
      phase: 'before',
      side: [],
      main: 'start',
    }),
    clock: signal('0:00'),
    ignored: signal(false),
    startLabel: signal<BrewBarStartLabel | undefined>(undefined),
    press: jasmine.createSpy<(action: BrewBarAction) => void>('press'),
  };
  public readonly timer = {
    status: signal<TimerStatus | undefined>(NEW_TIMER_STATUS),
    now: () => this.time,
    ticks$: new Subject<void>(),
  };
  public readonly devices = signal<LiveDevices>({
    scale: false,
    pressure: false,
    temperature: false,
    machine: null,
    espresso: true,
  });
  public readonly sources = signal<readonly LiveSource[]>([]);
  public readonly faults = signal<readonly string[]>([]);
  public readonly readings$ = new Subject<LiveReading>();
  public readonly stopped$ = new Subject<void>();
  public readonly firstDrip = {
    seconds: () => this.firstDripAt,
    button: signal<string | null>(null),
    locate: (): null => null,
    correct: jasmine.createSpy('correct'),
  };
  public readonly graph = {
    label: signal('Graph'),
    curves: signal<readonly LiveCurve[]>([]),
    toggleCurve: jasmine.createSpy('toggleCurve'),
    chooseReference: jasmine.createSpy('chooseReference'),
    show: jasmine.createSpy('show').and.resolveTo(),
    resize: jasmine.createSpy('resize'),
    close: jasmine.createSpy('close'),
  };
  public readonly zeroPressure = jasmine.createSpy('zeroPressure');

  /** The timer ticks, and the brew is that old now. */
  public tick(seconds: number): void {
    this.time = { seconds, milliseconds: 0 };
    this.timer.ticks$.next();
  }

  public connect(devices: Partial<LiveDevices>): void {
    this.devices.update((before) => ({ ...before, ...devices }));
  }
}
