import { signal } from '@angular/core';

import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { BrewReading } from '../brew-session';
import { ReadingPath } from '../reading-path';
import { sourcesOf, type ConnectedForBrew } from '../rules/measure-sources';
import { linkScale, SayingScale } from './linked-scale';
import { RecorderByHand } from './recorder-by-hand';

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
  /** It is there once connect() names a scale. */
  public readonly scale: SayingScale;
  public readonly link: ReturnType<typeof linkScale>;
  /** What the brew answers. It is recorded, and its field still wants a first drip. */
  public readonly is = {
    awaitsShot: false,
    barista: false,
    ignored: false,
    records: true,
    runs: true,
    shotToCome: false,
    wantsFirstDrip: true,
  };
  public style = PREPARATION_STYLE_TYPE.ESPRESSO;
  public readonly settings = { bluetooth_scale_first_drip_threshold: 0.5 };
  /** Each reading that a view was told. */
  public readonly told: BrewReading[] = [];
  /** What the brew and its stops were told, in turn: [the kind, its values]. */
  public readonly heard: (readonly unknown[])[] = [];
  public readonly path: ReadingPath;
  private readonly connected = signal(NO_DEVICES);

  constructor(cells: { twoCells?: boolean } = {}) {
    this.scale = new SayingScale('scale', cells);
    this.link = linkScale(null);
    this.path = this.openPath();
    this.path.changes$.subscribe((reading) => this.told.push(reading));
  }

  /** These devices, and no others, are there now. */
  public connect(devices: Partial<ConnectedForBrew>): void {
    this.connected.set({ ...NO_DEVICES, ...devices });
    this.link.connect(devices.scale ? this.scale : null);
  }

  public press(actual: number, old = actual): void {
    this.path.pressure({ actual, old });
  }

  public heat(actual: number, old = actual): void {
    this.path.temperature({ actual, old });
  }

  /** The scale reports these weights, ten in a second from `ms` on. */
  public weigh(ms: number, ...grams: number[]): void {
    grams.forEach((weight, i) => {
      this.brew.at(ms + i * 100);
      this.scale.weigh(weight);
    });
  }

  /** What it was told of this kind. */
  public heardOf(kind: string): unknown[][] {
    return this.heard
      .filter(([told]) => told === kind)
      .map(([, ...values]) => values);
  }

  private openPath(): ReadingPath {
    const note =
      (kind: string) =>
      (...values: unknown[]) =>
        void this.heard.push([kind, ...values]);
    const { brew, is, link, settings } = this;
    return new ReadingPath(
      {
        seconds: () => brew.seconds,
        sources: () => sourcesOf(this.connected()),
        runs: () => is.runs,
        records: () => is.records,
        awaitsShot: () => is.awaitsShot,
        shotIsToCome: () => is.shotToCome,
        barista: () => is.barista,
        ignored: () => is.ignored,
        wantsFirstDrip: () => is.wantsFirstDrip,
        style: () => this.style,
        settings: () => settings,
        scale: link.link,
        stops: { follow: note('follow'), holdIfNone: note('holdIfNone') },
        recorder: brew.recorder,
      },
      {
        amount: note('amount'),
        firstDrip: note('firstDrip'),
        weighed: note('weighed'),
        pressed: note('pressed'),
        silent: note('silent'),
      },
    );
  }
}
