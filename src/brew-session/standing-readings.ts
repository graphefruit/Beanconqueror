import { Subscription, timer } from 'rxjs';

import { roundedNumber } from '../stores/core/rounded-number';
import type { DeviceReading } from './last-readings';
import type { BrewMachine, MachineFrame } from './machines/brew-machine';
import type { SourceDevice } from './rules/measure-sources';
import type { SensorReading } from './rules/sensor-reading';
import type { StandingListener } from './sensor-links';

/** The driver of a machine tells nobody that it holds another report by now. */
const LOOK_EVERY_MS = 1000;

export interface StandingReadingsOptions {
  /** What uses the machine of the brew, undefined without one, see MachineLink. */
  readonly machine: () => Pick<BrewMachine, 'standing'> | undefined;
  /**
   * The brew has yet to begin, or its machine the shot: from then on the brew hears of that by
   * itself. Not of a stored brew, which leaves its devices alone until it is recorded anew.
   */
  readonly isToBegin: () => boolean;
}

/** Whoever runs the brew. */
export interface StandingReadingsListener {
  /** All that a device measures now, for a view; nothing where it is away. See ReadingPath. */
  show(from: SourceDevice, reading: Readonly<DeviceReading>): void;
  /**
   * The machine sends something, see BrewSources. When it was lost between two shots, nobody else
   * says before the next one that it is back.
   */
  machineAnswered(): void;
}

/** As a view gets it in the shot as well. */
function readingOf({
  pressure,
  temperature,
  weight,
}: MachineFrame): DeviceReading {
  return {
    ...(pressure !== undefined && { pressure: roundedNumber(pressure, 2) }),
    ...(temperature !== undefined && {
      temperature: roundedNumber(temperature, 2),
    }),
    ...(weight && { weight: weight.actual }),
  };
}

/**
 * What sensors and machine measure before a brew begins, for whoever shows it: nothing of it is
 * recorded, and nothing follows from it. The sensors tell each reading, see SensorLinks. A machine
 * tells a brew nothing before its shot, so what its driver holds is looked at once a second, which
 * sends nothing to it. What lies on the scale is told in any case, see ReadingPath.
 */
export class StandingReadings implements StandingListener {
  /** A view has something of the machine that stands. */
  private hasMachine = false;
  private readonly life = new Subscription();

  constructor(
    private readonly options: StandingReadingsOptions,
    private readonly brew: StandingReadingsListener,
  ) {}

  /** The brew opens. From now on its machine is looked at, until dispose(). */
  public open(): void {
    this.life.add(timer(0, LOOK_EVERY_MS).subscribe(() => this.look()));
  }

  public pressure({ actual }: SensorReading): void {
    this.brew.show('pressureSensor', { pressure: roundedNumber(actual, 2) });
  }

  public temperature({ actual }: SensorReading): void {
    this.brew.show('thermometer', { temperature: roundedNumber(actual, 2) });
  }

  /** The brew is left. */
  public dispose(): void {
    this.life.unsubscribe();
  }

  private look(): void {
    const { isToBegin, machine } = this.options;
    if (!isToBegin()) {
      this.hasMachine = false;
      return;
    }
    const frame = machine()?.standing?.();
    if (frame) {
      this.brew.machineAnswered();
      this.brew.show('machine', readingOf(frame));
    } else if (this.hasMachine) {
      this.brew.show('machine', {});
    }
    this.hasMachine = frame !== undefined;
  }
}
