import { signal } from '@angular/core';

import type { BrewReading } from '../brew-session';
import { ReadingPath } from '../reading-path';
import { sourcesOf, type ConnectedForBrew } from '../rules/measure-sources';
import { ESPRESSO, RecorderByHand, steady } from './recorder-by-hand';

/** An espresso without a device. */
export const NO_DEVICES: ConnectedForBrew = {
  machine: undefined,
  machineAway: false,
  scale: false,
  scaleSilent: false,
  twoWeights: false,
  pressureSensor: false,
  thermometer: false,
  espresso: true,
  barista: false,
};

/**
 * What becomes of the readings of a brew that a test runs by hand: it says what is connected,
 * and what the brew answers when it is asked.
 */
export class PathByHand {
  public readonly brew = new RecorderByHand();
  public readonly connected = signal(NO_DEVICES);
  public readonly scale = { weighs: false, grams: 0 };
  public isToCome = false;
  /** Each reading that a view was told. */
  public readonly told: BrewReading[] = [];
  /** What the brew was told, in turn: [the kind, its values]. */
  public readonly heard: (readonly unknown[])[] = [];
  public readonly path = new ReadingPath(
    {
      seconds: () => this.brew.seconds,
      sources: () => sourcesOf(this.connected()),
      shotIsToCome: () => this.isToCome,
      scale: {
        weighs: () => this.scale.weighs,
        weight: () => this.scale.grams,
      },
      recorder: this.brew.recorder,
    },
    {
      weighedByMachine: (weight, flow) => {
        this.heard.push(['weighedByMachine', weight.actual, flow]);
        this.brew.recorder.weight(weight, ESPRESSO);
      },
      pressed: (bar) => this.heard.push(['pressed', bar]),
    },
  );

  constructor() {
    this.path.changes$.subscribe((reading) => this.told.push(reading));
  }

  /** These devices, and no others, are there now. */
  public connect(devices: Partial<ConnectedForBrew>): void {
    this.connected.set({ ...NO_DEVICES, ...devices });
  }

  /** The brew takes a weight, and the scale shows another one. */
  public weigh(taken: number, shown = taken): void {
    this.brew.recorder.weight(steady(taken), ESPRESSO, shown);
    this.path.take('scale', { weight: shown });
  }

  public press(actual: number, old = actual): void {
    this.path.pressure({ actual, old });
  }

  public heat(actual: number, old = actual): void {
    this.path.temperature({ actual, old });
  }
}
