import { signal } from '@angular/core';

import { Subscription, timer } from 'rxjs';

import type { PressureDevice } from '../classes/devices/pressureBluetoothDevice';
import type { TemperatureDevice } from '../classes/devices/temperatureBluetoothDevice';
import {
  DEVICE_SILENCE_MS,
  deviceSilenceHint,
} from './rules/deviceSilenceHint';
import { plausiblePressure, type SensorReading } from './rules/sensor-reading';
import type { StartCause } from './rules/start-rules';

/** The two sensors of a brew, by what they measure. */
export type Sensor = 'pressure' | 'temperature';

const SENSORS: readonly Sensor[] = ['pressure', 'temperature'];

/** A PRS and a Bookoo that connect are told to stop first, and this much later to send. */
const RESTART_MS = 300;
/** A sensor that has just connected gets this long until it is set to zero. */
const SETTLE_MS = 1000;

/** The starts out of the wait for the first weight, which has begun with a zero. */
const OUT_OF_WAIT: readonly StartCause[] = ['scaleWeight', 'startNow'];

/** What is logged when a pressure sensor does not take one of its commands. */
const REFUSED = {
  updateZero: 'Pressure device - set to zero failed',
  enableValueTransmission: 'Pressure device - enable transmission failed',
  disableValueTransmission: 'Pressure device - disable transmission failed',
} as const;

/** What a brew needs of a connected pressure sensor. */
export type PressureSensor = Pick<
  PressureDevice,
  keyof typeof REFUSED | 'device_name' | 'pressureChange' | 'supportsZeroing'
>;

/** What a brew needs of a connected thermometer. */
export type Thermometer = Pick<TemperatureDevice, 'temperatureChange'>;

/** What the links ask each time they need it, so that none of it is kept twice. */
export interface SensorLinksOptions {
  /** The sensor that is connected now. A brew can begin without one and get it later. */
  readonly pressureSensor: () => PressureSensor | null;
  readonly thermometer: () => Thermometer | null;
  /** Whether the brew takes the value from this sensor, once it is connected. */
  readonly isSource: (sensor: Sensor) => boolean;
  /** Whether the clock of the brew runs. */
  readonly running: () => boolean;
  /** Whether the app waits for the first weight, which comes long after the pressure. */
  readonly waitsForWeight: () => boolean;
  /**
   * The value from which on a sensor starts the brew; undefined where it starts
   * none. It may do so also where the brew does not take the value from it. A
   * pressure sensor that does neither is told nothing.
   */
  readonly startsAt: () => Readonly<Partial<Record<Sensor, number>>>;
}

/** Whoever runs the brew. */
export interface SensorListener {
  /** A reading while the clock runs. */
  pressure(reading: SensorReading): void;
  temperature(reading: SensorReading): void;
  /**
   * Gets what they measure before the brew begins: a view shows that, and nothing of it is
   * recorded. Without it a sensor is heard before the start only where it can bring that about.
   */
  readonly standing?: StandingListener;
  /** While the clock stands, a sensor reached the value from which on it starts the brew. */
  reached(sensor: Sensor): void;
  /** The pressure sensor is connected but sends nothing. `hint` is the key of what to say. */
  silent(hint: string, sensorName: string): void;
  /** For the log: the pressure sensor did not take a command. The brew goes on all the same. */
  failed(message: string, error: unknown): void;
}

/** Hears a sensor that will measure the brew, before that begins. */
export type StandingListener = Pick<SensorListener, Sensor>;

/**
 * The pressure sensor and the thermometer of an open brew. This is the one place
 * that reads them, and that tells the pressure sensor to set itself to zero, to
 * send and to stop. Both can connect, go and come back at any time. Whoever
 * opened the brew says what happens to it.
 */
export class SensorLinks {
  private readonly shownHint = signal<string | null>(null);
  /** The key of the hint while the pressure sensor is connected and has sent nothing yet. */
  public readonly silenceHint = this.shownHint.asReadonly();

  private readonly listening: Partial<Record<Sensor, Subscription>> = {};
  /** The brew uses its sensors: it has opened, began before that or was reset. */
  private inUse = false;
  /** The pressure sensor was told to send, or is about to be. */
  private pressureIsOn = false;
  /** The one that was told to stop and is to send again in a moment. */
  private restarting: PressureSensor | undefined;
  /** It was to be set to zero after it had connected, but could be under pressure then. */
  private zeroIsDue = false;
  /** The second that a pressure sensor gets until then. */
  private settling = Subscription.EMPTY;
  /** From its start until its reset, so in a pause as well. */
  private begun = false;
  /** Those that start no brew until they have measured less than what starts one. */
  private readonly mustFall = new Set<Sensor>();
  /** Closed once the brew was left; that ends what still waits. */
  private readonly life = new Subscription();

  constructor(
    private readonly options: SensorLinksOptions,
    private readonly listener: SensorListener,
  ) {}

  /**
   * The brew opens, with the sensors that are connected. Setting back its other
   * devices takes a while: one that began before that has its sensors already,
   * and keeps them, unless another method was chosen in between. Not to be called
   * for a stored brew: until its reset, after which it is recorded anew, it leaves
   * the sensors alone.
   */
  public open(): void {
    if (this.use()) {
      SENSORS.forEach((sensor) => this.join(sensor));
    }
  }

  /**
   * A sensor connected; a brew that does not use them yet takes it later. A pressure
   * sensor is told to stop and then to send, and is set to zero a second later, or
   * with the next reset if it could be under pressure by then. Resolves once it is to
   * send or there is nothing left to tell. What still waits when the brew is left
   * never resolves.
   */
  public async connected(sensor: Sensor): Promise<void> {
    if (!this.inUse) {
      // The zero of a brew that opens within that second can come too early for it.
      if (sensor === 'pressure') {
        this.zeroOnceSettled();
      }
    } else if (sensor === 'pressure') {
      await this.restartPressure();
    } else {
      this.join(sensor);
    }
  }

  public disconnected(sensor: Sensor): void {
    this.detach(sensor);
  }

  /**
   * To call when isSource() or startsAt() may answer otherwise, as after another
   * method or machine was chosen: a sensor is listened to, or no more, and the
   * pressure sensor is switched on or off, once for each change. Resolves as
   * connected() does.
   */
  public async sourcesChanged(): Promise<void> {
    if (!this.inUse) {
      return;
    }
    this.follow('temperature');
    const isNeeded = this.needs('pressure');
    if (isNeeded === this.pressureIsOn) {
      if (!this.restarting) {
        this.follow('pressure');
      }
      return;
    }
    this.pressureIsOn = isNeeded;
    if (isNeeded) {
      await this.restartPressure();
    } else {
      this.detach('pressure');
      this.turnPressureOff();
    }
  }

  /**
   * What the sensor measures now counts as no pressure. Somebody asks for this, so
   * an espresso does it also before it uses its sensors, as while it is edited.
   */
  public zeroPressure(): void {
    this.zeroIsDue = false;
    const sensor = this.pressureSensor();
    if (sensor?.supportsZeroing) {
      void this.tell(sensor, 'updateZero');
    }
  }

  /**
   * Whether the brew has its pressure from a sensor that is there and that zeroPressure() sets to
   * zero. Some cannot, and it does nothing with them. Read from signals.
   */
  public canZeroPressure(): boolean {
    const { isSource, pressureSensor } = this.options;
    return isSource('pressure') && pressureSensor()?.supportsZeroing === true;
  }

  /** The clock is about to start. */
  public start(cause: StartCause): void {
    const startsAt = this.options.startsAt();
    const isZeroed = this.use();
    this.begun = true;
    // It may be hot still when the brew is reset, also while the clock runs.
    this.mustFall.add('temperature');
    // The pressure may be there already where it starts brews, and so it may be in the
    // wait for the first weight.
    if (
      !isZeroed &&
      startsAt.pressure === undefined &&
      !OUT_OF_WAIT.includes(cause)
    ) {
      this.zeroPressure();
    }
    for (const sensor of SENSORS) {
      // The one that started the brew is listened to already.
      if (startsAt[sensor] === undefined || cause !== sensor) {
        this.attach(sensor);
      }
    }
  }

  /** The clock stands. */
  public pause(): void {
    SENSORS.forEach((sensor) => this.detach(sensor));
  }

  /** The clock is about to go on. */
  public resume(): void {
    SENSORS.forEach((sensor) => this.attach(sensor));
  }

  /**
   * The brew is before its start again, where only what starts it or is shown is
   * listened to; the pressure sensor goes on sending. The next one can run by then, as it
   * takes a while to set a scale back, and hears its sensors on.
   */
  public reset(): void {
    this.use();
    this.begun = false;
    this.mustFall.add('temperature');
    this.zeroWhereDue();
    SENSORS.forEach((sensor) => this.join(sensor));
  }

  /**
   * The brew is gone without a reset, as one that a taken back import leaves behind: they start the
   * next one again, but are told nothing. What reset() does besides waits for that. Nobody has asked
   * for another brew, so what is still under pressure or hot begins none.
   */
  public forgetBrew(): void {
    if (this.begun) {
      this.begun = false;
      SENSORS.forEach((sensor) => this.mustFall.add(sensor));
      SENSORS.forEach((sensor) => this.join(sensor));
    }
  }

  /**
   * From now on they may start a brew, which until then only a machine did. What is under pressure
   * or hot by that time begins none.
   */
  public machineHasGone(): void {
    SENSORS.forEach((sensor) => this.mustFall.add(sensor));
  }

  /** The brew is left: nothing goes on, and the pressure sensor saves its battery. */
  public dispose(): void {
    SENSORS.forEach((sensor) => this.detach(sensor));
    if (this.pressureIsOn) {
      this.turnPressureOff();
    }
    this.life.unsubscribe();
  }

  /**
   * Returns true the first time: the pressure sensor of an espresso is set to zero
   * then, and sends. Later it only catches up with what has changed in this very
   * moment, of which the links are told a little later.
   */
  private use(): boolean {
    if (this.inUse) {
      void this.sourcesChanged();
      return false;
    }
    this.inUse = true;
    this.pressureIsOn = this.needs('pressure');
    this.zeroPressure();
    void this.tell(this.pressureSensor(), 'enableValueTransmission');
    return true;
  }

  /** The one the brew has a use for: none for a filter brew, nor once it was left. */
  private pressureSensor(): PressureSensor | null {
    return this.needs('pressure') ? this.options.pressureSensor() : null;
  }

  private thermometer(): Thermometer | null {
    return this.needs('temperature') ? this.options.thermometer() : null;
  }

  /** It measures the brew, or starts it. */
  private needs(sensor: Sensor): boolean {
    return (
      !this.life.closed &&
      (this.options.isSource(sensor) || this.starts(sensor))
    );
  }

  private starts(sensor: Sensor): boolean {
    return this.options.startsAt()[sensor] !== undefined;
  }

  /** Also where the brew has no use for it any more. */
  private turnPressureOff(): void {
    void this.tell(this.options.pressureSensor(), 'disableValueTransmission');
  }

  /** Nothing once the brew was left. A sensor that is just going away refuses every command. */
  private async tell(
    sensor: PressureSensor | null,
    command: keyof typeof REFUSED,
  ): Promise<void> {
    if (this.life.closed) {
      return;
    }
    try {
      await sensor?.[command]();
    } catch (error) {
      this.listener.failed(REFUSED[command], error);
    }
  }

  private async restartPressure(): Promise<void> {
    const sensor = this.pressureSensor();
    if (!sensor) {
      return;
    }
    this.pressureIsOn = true;
    this.restarting = sensor;
    this.zeroOnceSettled();
    this.detach('pressure');
    await this.tell(sensor, 'disableValueTransmission');
    await this.wait(RESTART_MS);
    if (this.restarting === sensor) {
      this.restarting = undefined;
    }
    if (this.pressureSensor() !== sensor) {
      // It went away meanwhile, another one came, or another method was chosen.
      return;
    }
    void this.tell(sensor, 'enableValueTransmission');
    this.join('pressure');
  }

  /** Sets a pressure sensor to zero in a second. A brew that opens only after that does so then. */
  private zeroOnceSettled(): void {
    this.settling.unsubscribe();
    this.settling = timer(SETTLE_MS).subscribe(() => {
      this.zeroIsDue = this.inUse;
      this.zeroWhereDue();
    });
    this.life.add(this.settling);
  }

  /**
   * Not while the machine can press on it: that would count as none, and all it
   * measures from then on would be too low.
   */
  private zeroWhereDue(): void {
    const canBePressed =
      this.begun || this.options.running() || this.options.waitsForWeight();
    if (this.zeroIsDue && !canBePressed) {
      this.zeroPressure();
    }
  }

  /** Never resolves once the brew was left. */
  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.life.add(timer(ms).subscribe(() => resolve()));
    });
  }

  /** From now on a sensor is listened to where something comes of its readings, else no more. */
  private join(sensor: Sensor): void {
    if (this.counts(sensor)) {
      this.attach(sensor);
    } else {
      this.detach(sensor);
    }
  }

  /** While the clock runs it has to measure the brew, and before that to start it or to be shown. */
  private counts(sensor: Sensor): boolean {
    return this.options.running()
      ? this.options.isSource(sensor)
      : this.starts(sensor) || this.isShown(sensor);
  }

  /** A view shows what it measures before the brew. */
  private isShown(sensor: Sensor): boolean {
    return (
      this.listener.standing !== undefined && this.options.isSource(sensor)
    );
  }

  /** Joins it where that has changed. In a pause nobody is heard. */
  private follow(sensor: Sensor): void {
    const isPaused = this.begun && !this.options.running();
    const isHeard = this.listening[sensor]?.closed === false;
    if (!isPaused && isHeard !== this.counts(sensor)) {
      this.join(sensor);
    }
  }

  private detach(sensor: Sensor): void {
    this.listening[sensor]?.unsubscribe();
  }

  private attach(sensor: Sensor): void {
    this.detach(sensor);
    this.listening[sensor] =
      sensor === 'pressure'
        ? this.listenToPressure(this.pressureSensor())
        : this.listenToTemperature(this.thermometer());
  }

  private listenToPressure(
    sensor: PressureSensor | null,
  ): Subscription | undefined {
    if (!sensor) {
      return undefined;
    }
    const take = this.taking('pressure');
    const silence = this.watchSilence(sensor.device_name);
    const listening = sensor.pressureChange.subscribe((reported) => {
      silence.unsubscribe();
      take(plausiblePressure(reported));
    });
    listening.add(silence);
    return listening;
  }

  private listenToTemperature(
    sensor: Thermometer | null,
  ): Subscription | undefined {
    const take = this.taking('temperature');
    return sensor?.temperatureChange.subscribe(({ actual, old }) =>
      take({ actual, old }),
    );
  }

  /** What becomes of the readings of a sensor from now on. They start the brew once at most. */
  private taking(sensor: Sensor): (reading: SensorReading) => void {
    let reached = false;
    return (reading) => {
      if (this.options.running()) {
        // One that has only started the brew is not recorded.
        if (this.options.isSource(sensor)) {
          this.listener[sensor](reading);
        }
        return;
      }
      if (this.isShown(sensor) && !this.begun) {
        this.listener.standing[sensor](reading);
      }
      const startsAt = this.options.startsAt()[sensor];
      if (startsAt === undefined || reached) {
        return;
      }
      if (reading.actual < startsAt) {
        this.mustFall.delete(sensor);
      } else if (reading.actual >= startsAt && !this.mustFall.has(sensor)) {
        reached = true;
        this.listener.reached(sensor);
      }
    };
  }

  /** Shows a hint when no reading comes in time. To be ended by the first one, which takes it back. */
  private watchSilence(sensorName: string): Subscription {
    const late = timer(DEVICE_SILENCE_MS).subscribe(() => {
      const hint = deviceSilenceHint({
        device: 'pressure',
        sendsOnlyOnChange: false,
        timerRunning: this.options.running(),
      });
      if (hint !== null) {
        this.shownHint.set(hint);
        this.listener.silent(hint, sensorName);
      }
    });
    return new Subscription(() => {
      late.unsubscribe();
      this.shownHint.set(null);
    });
  }
}
