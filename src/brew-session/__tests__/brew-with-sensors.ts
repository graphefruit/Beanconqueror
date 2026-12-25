import type { PressureDevice } from '../../classes/devices/pressureBluetoothDevice';
import { FakeThermometer } from '../../stores/devices/__tests__/fake-devices';
import type { StartCause } from '../rules/start-rules';
import { SensorLinks, type Sensor } from '../sensor-links';
import { RecordedPressure } from './recorded-devices';

/** What an espresso tells its pressure sensor when it opens. */
export const OPENED = ['ZERO', 'ENABLE'];
/** What a pressure sensor is told that comes into an open brew. */
export const RESTARTED = ['DISABLE', 'ENABLE'];
/** The time between these two. */
export const RESTART_MS = 300;
/** The time from the connection until it is set to zero. */
export const SETTLE_MS = 1000;

/**
 * A brew as SensorLinks sees it: two connected sensors, a clock that runs or
 * stands, and someone who hears what comes of the readings.
 */
export class BrewWithSensors {
  public sensor: RecordedPressure | null = new RecordedPressure();
  public thermometer: FakeThermometer | null = new FakeThermometer();
  public espresso = true;
  /** A machine beside the sensors measures the same. */
  public machine = false;
  public running = false;
  public waitsForWeight = false;
  /** From which values on a sensor starts a brew; the pressure starts an espresso only. */
  public startsAt: Partial<Record<Sensor, number>> = {};
  public readonly links: SensorLinks;
  private readonly told: unknown[] = [];

  /** With `isShown` a view shows what they measure before the brew. */
  public constructor(
    pressureSensor: () => PressureDevice | null = () => this.sensor,
    { isShown = false } = {},
  ) {
    this.links = new SensorLinks(
      {
        pressureSensor,
        thermometer: () => this.thermometer,
        isSource: (sensor) =>
          !this.machine && (sensor !== 'pressure' || this.espresso),
        running: () => this.running,
        waitsForWeight: () => this.waitsForWeight,
        startsAt: () =>
          this.espresso
            ? this.startsAt
            : { temperature: this.startsAt.temperature },
      },
      {
        pressure: (reading) => this.told.push(['pressure', reading]),
        temperature: (reading) => this.told.push(['temperature', reading]),
        standing: isShown
          ? {
              pressure: ({ actual }) =>
                this.told.push(['pressure stands at', actual]),
              temperature: ({ actual }) =>
                this.told.push(['temperature stands at', actual]),
            }
          : undefined,
        reached: (sensor) => this.told.push([sensor, 'reached']),
        silent: (hint, name) =>
          this.told.push([hint, name, this.links.silenceHint()]),
        failed: (message) => this.told.push(message),
      },
    );
  }

  /** What the brew was told since the last time this was asked. */
  public news(): unknown[] {
    return this.told.splice(0);
  }

  /** What the pressure sensor was told since the last time this was asked. */
  public commands(): string[] {
    return this.sensor.commands.splice(0);
  }

  /** How many listen to the pressure sensor and to the thermometer. */
  public listeners(): [number, number] {
    return [
      this.sensor.pressureChange.observers.length,
      this.thermometer.temperatureChange.observers.length,
    ];
  }

  public report(sensor: Sensor, actual: number, old = 0): void {
    const reading = { actual, old, date: new Date() };
    if (sensor === 'pressure') {
      this.sensor.pressureChange.emit(reading);
    } else {
      this.thermometer.temperatureChange.emit(reading);
    }
  }

  /** The clock runs once the sensors were told, as in the app. */
  public start(cause: StartCause = 'button'): void {
    this.waitsForWeight = false;
    this.links.start(cause);
    this.running = true;
  }

  public pause(): void {
    this.running = false;
    this.links.pause();
  }

  public resume(): void {
    this.links.resume();
    this.running = true;
  }

  /**
   * The sensors are told at the end of a reset, as in the app, which sets the
   * scale back first. That takes a while, in which `meanwhile` happens.
   */
  public reset(meanwhile: () => void = () => undefined): void {
    this.waitsForWeight = false;
    this.running = false;
    meanwhile();
    this.links.reset();
  }
}
