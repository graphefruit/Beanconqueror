import { signal } from '@angular/core';

import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { BREW_FORM, type BrewMode } from '../brew-modes';
import type { BrewReading } from '../brew-session';
import { BrewSources } from '../brew-sources';
import { ReadingPath } from '../reading-path';
import type { ConnectedForBrew } from '../rules/measure-sources';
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
    ignored: false,
    machineHasEnded: false,
    records: true,
    runs: true,
    shotToCome: false,
    wantsFirstDrip: true,
  };
  public style = PREPARATION_STYLE_TYPE.ESPRESSO;
  /** That of the form, until a test makes it another one. */
  public readonly mode: BrewMode = { ...BREW_FORM };
  /** Nothing ends a brew by itself but its machine. */
  public readonly settings = {
    bluetooth_scale_first_drip_threshold: 0.5,
    bluetooth_scale_espresso_stop_on_no_weight_change: false,
    bluetooth_scale_espresso_stop_on_no_weight_change_min_flow: 0.1,
    pressure_threshold_stop_shot_active: false,
    pressure_threshold_stop_shot_bar: 0.1,
  };
  /** Each reading that a view was told. */
  public readonly told: BrewReading[] = [];
  /** What the brew and its stops were told, in turn: [the kind, its values]. */
  public readonly heard: (readonly unknown[])[] = [];
  /** The stops at a weight, which only note down what they hear. */
  public readonly stops = {
    follow: this.note('follow'),
    holdIfNone: this.note('holdIfNone'),
  };
  public readonly path: ReadingPath;
  private readonly connected = signal(NO_DEVICES);
  /** By what is connected; nothing is held. */
  public readonly sources = new BrewSources(this.connected);

  constructor(cells: { twoCells?: boolean } = {}) {
    this.scale = new SayingScale('scale', cells);
    this.link = linkScale(null);
    this.path = this.openPath();
    this.path.changes$.subscribe((reading) => this.told.push(reading));
  }

  /** These devices, and no others, are there now. */
  public connect(devices: Partial<ConnectedForBrew>): void {
    this.connected.set({ ...NO_DEVICES, ...devices });
    this.link.app.isSource = this.sources.current().weight === 'scale';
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

  private note(kind: string): (...values: unknown[]) => void {
    return (...values) => void this.heard.push([kind, ...values]);
  }

  private openPath(): ReadingPath {
    const { brew, is, link, mode, settings, stops } = this;
    return new ReadingPath(
      {
        pass: (work) => work(),
        seconds: () => brew.seconds,
        sources: () => this.sources.current(),
        runs: () => is.runs,
        records: () => is.records,
        awaitsShot: () => is.awaitsShot,
        shotIsToCome: () => is.shotToCome,
        mode,
        ignored: () => is.ignored,
        wantsFirstDrip: () => is.wantsFirstDrip,
        style: () => this.style,
        dose: () => 18,
        programWeight: () => undefined,
        machine: () => undefined,
        listening: () => undefined,
        machineHasEnded: () => is.machineHasEnded,
        settings: () => settings,
        scale: link.link,
        stops,
        recorder: brew.recorder,
      },
      {
        amount: this.note('amount'),
        firstDrip: this.note('firstDrip'),
        ends: this.note('ends'),
        notice: this.note('notice'),
        silent: this.note('silent'),
        coffeeBesideLost: this.note('coffeeBesideLost'),
      },
    );
  }
}
