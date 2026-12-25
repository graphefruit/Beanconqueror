import type { ScaleReading } from './rules/scale-reading';
import type { SensorReading } from './rules/sensor-reading';

/** As often as real scales and sensors do; e2e/perf/live-start.ts counts what is sent by this interval. */
const SENDS_EVERY_MS = 100;
const HIGHEST_BAR = 16;
const HIGHEST_CELSIUS = 90;

/** Whoever runs the brew. Its sources say which of them it takes, as with real devices. */
export interface MadeUpReadingsListener {
  pressure(reading: SensorReading): void;
  temperature(reading: SensorReading): void;
  weight(reading: Partial<ScaleReading>): void;
}

/**
 * A scale, a pressure sensor and a thermometer that are none. In a browser there is no
 * Bluetooth, and a brew is recorded with these readings, so that its graph can be looked at.
 */
export class MadeUpReadings {
  private sending: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly brew: MadeUpReadingsListener) {}

  /** The brew begins: the weight rises from 0 g on, the sensors go on from anywhere. */
  public start(): void {
    this.stop();
    let grams = 0;
    let bar = between(0, HIGHEST_BAR);
    let celsius = between(0, HIGHEST_CELSIUS);
    this.sending = setInterval(() => {
      grams += between(0.1, 2);
      bar = near(bar, HIGHEST_BAR);
      celsius = near(celsius, HIGHEST_CELSIUS);
      this.brew.pressure({ actual: bar, old: bar });
      this.brew.temperature({ actual: celsius, old: celsius });
      this.brew.weight({ actual: grams, old: 1, smoothed: 1, oldSmoothed: 1 });
    }, SENDS_EVERY_MS);
  }

  public stop(): void {
    clearInterval(this.sending);
  }
}

function between(least: number, most: number): number {
  const value = (randomByte() / 256) * (most - least) + least;
  return Math.floor(value * 100) / 100;
}

/** Pressure and temperature wander, as a jump across the whole axis is no reading. */
function near(value: number, most: number): number {
  const step = (randomByte() / 255 - 0.5) * 0.6;
  return Math.min(most, Math.max(0, value + step));
}

function randomByte(): number {
  return crypto.getRandomValues(new Uint8Array(1))[0];
}
