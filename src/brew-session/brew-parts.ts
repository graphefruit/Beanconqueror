import { computed, type Signal } from '@angular/core';

import type { Observable } from 'rxjs';

import { BrewFlow } from '../classes/brew/brewFlow';
import { PREPARATION_STYLE_TYPE } from '../enums/preparations/preparationStyleTypes';
import type { ISettings } from '../interfaces/settings/iSettings';
import type { DeepReadonly } from '../stores/core/read-only';
import type { DeviceState } from '../stores/devices/device-state';
import {
  differentRoles,
  readSetups,
  setupValues,
} from '../stores/settings/scale-role-rules';
import { BrewEnd } from './brew-end';
import type { BrewPlan, BrewSessionOptions } from './brew-session';
import { BrewSources } from './brew-sources';
import { FlowRecorder, type ChartSink } from './flow-recorder';
import {
  MachineLink,
  type MachineLinkListener,
  type MachineLinkOptions,
} from './machine-link';
import type { BrewMachine, MachineFrame } from './machines/brew-machine';
import { MadeUpReadings } from './made-up-readings';
import { MeasuredValues } from './measured-values';
import type { Passes } from './passes';
import { ReadingPath, type ReadingPathListener } from './reading-path';
import type { SilentDevice } from './rules/deviceSilenceHint';
import { holdsUpStart } from './rules/machine-capabilities';
import {
  suppliersInReach,
  type ConnectedForBrew,
} from './rules/measure-sources';
import { startTriggers } from './rules/start-rules';
import { ScaleLink } from './scale-link';
import { SensorLinks, type Sensor } from './sensor-links';
import { SessionClock } from './session-clock';
import { StandingReadings } from './standing-readings';
import { WeightStops, type WeightStopsListener } from './weight-stops';

/** A device of the app has connected (`came`), or its connection is gone. */
export interface DeviceChange {
  readonly device: 'scale' | Sensor;
  readonly came: boolean;
}

/** What a brew has of the app around it. */
export interface AppOfBrew {
  readonly devices: Pick<
    DeviceState,
    | 'pressureConnected'
    | 'pressureDevice'
    | 'scale'
    | 'temperatureConnected'
    | 'temperatureDevice'
  >;
  /** Told at once, when `devices` has it. */
  readonly deviceChanges$: Observable<DeviceChange>;
  /** The id of the scale that the app looks for while none is connected, '' for none. */
  readonly awaitedScale: () => string;
  /**
   * Not in a browser: all devices count as connected there, and what they measure is made up.
   */
  readonly hasBluetooth: boolean;
  readonly settings: Signal<DeepReadonly<ISettings>>;
  readonly callWebhook: () => void;
  /** Whether a brew runs here: the app opens none over it and lets go of no device then. */
  readonly noteRecording: (runs: boolean) => void;
  /** Texts for the note of a brew. */
  readonly words: Pick<MachineLinkOptions, 'failed' | 'nameOfGeneral'>;
  readonly log: (line: string) => void;
  /** What the user has to know of a brew whose screen is gone: `key` is that of the text. */
  readonly noticeAfterEnd: (key: string, tone: 'toast' | 'dialog') => void;
  readonly logError: (line: string, ...error: readonly unknown[]) => void;
}

/** What the parts ask besides what the screen has given, each time they need it. */
export interface BrewPartsOptions extends BrewSessionOptions {
  readonly app: AppOfBrew;
  /** From the start of the brew to its stop: the clock runs, or is about to. */
  readonly records: () => boolean;
  /** It waits for a shot that somebody starts at its machine; the clock runs already. */
  readonly awaitsShot: () => boolean;
  /** See StandingReadingsOptions. */
  readonly isToBegin: () => boolean;
  /** The user has the brew ignore the scale. */
  readonly ignored: () => boolean;
  /** Does all that a device sets off as one pass, see Passes. */
  readonly pass: Passes['run'];
}

/** Whoever runs the brew hears what no part can do for another one. */
export interface BrewPartsListener
  extends
    Omit<
      MachineLinkListener,
      'frame' | 'lost' | 'profile' | 'shotEnded' | 'stopTookNothing'
    >,
    Pick<ReadingPathListener, 'ends' | 'firstDrip'>,
    Pick<WeightStopsListener, 'named'> {
  /** The shot has reached the weight that is held for its machine, with `weight` in the cup. */
  stopIsDue(grams: number, weight: number): void;
  /** A sensor has reached the value from which on it starts a brew. */
  sensorStarts(sensor: Sensor): void;
  /** See ReadingPathListener and SensorListener. */
  silent(device: SilentDevice, hint: string, name: string): void;
}

/** For a session that nobody draws. */
const NO_CHART: ChartSink = {
  appendSample: () => undefined,
  replaceLast: () => undefined,
  addPause: () => undefined,
  load: () => undefined,
};

/**
 * The parts that a brew is run with, each with a state of its own. None of them knows another
 * one: what it needs of the others is asked here, and what its news mean for the others is done
 * here as well. When they begin and end is the affair of whoever runs the brew.
 */
export class BrewParts {
  public readonly clock = new SessionClock(() =>
    this.settings().brew_milliseconds
      ? { tickMs: 10, withMilliseconds: true }
      : { tickMs: 1000, withMilliseconds: false },
  );
  public readonly recorder = new FlowRecorder(
    { seconds: () => this.seconds(), now: () => Date.now() },
    this.options.chart ?? NO_CHART,
  );
  /** Reads the scale and tells it what to do; nothing else in a brew does. */
  public readonly scaleLink = this.linkScale();
  /** What sensors and machine measure before the brew, for a mode that tells of it. */
  public readonly standingReadings = this.showStanding();
  /** Reads the pressure sensor and the thermometer; nothing else in a brew does. */
  public readonly sensorLinks = this.linkSensors();
  /** The machine of the brew, if it has one; nothing else in a brew starts it or listens to it. */
  public readonly machineLink = this.linkMachine();
  /** The weights at which machine and webhook end the shot. */
  public readonly weightStops = this.linkWeightStops();
  /** Records what devices measure, and tells it. */
  public readonly readingPath = this.linkReadingPath();
  public readonly measuredValues = this.linkMeasuredValues();
  /** Belongs to the recording as well, but is stored nowhere. */
  public readonly brewEnd = new BrewEnd();
  /** Only in a browser, in place of scale and sensors. */
  public readonly madeUpReadings = this.options.app.hasBluetooth
    ? undefined
    : this.makeUpReadings();

  /** Where each value of the brew comes from. */
  public readonly brewSources = new BrewSources(() => this.connected());
  public readonly sources = this.brewSources.current;
  /** Without those that send nothing at the moment. */
  public readonly inReach = computed(() => suppliersInReach(this.sources()));
  /**
   * A weight can be taken from the scale into a field, as that of beans, whoever weighs the brew.
   * Not from one that came back silent.
   */
  public readonly scaleAtHand = computed(
    () =>
      !this.options.app.hasBluetooth ||
      (this.scaleLink.connected() && !this.scaleLink.unheard()),
  );
  /** What starts the brew now besides a tap. */
  public readonly triggers = computed(() =>
    startTriggers({
      machine: this.machineLink.chosen(),
      machineAway: this.sources().machineMissing,
      looksForMachine: holdsUpStart(this.options.machine?.connection()),
      barista: this.isSeries(),
      espresso: this.isEspresso(),
      devices: {
        scale: this.inReach().weight === 'scale',
        pressureSensor: this.hasPressureSensor(),
        thermometer: this.hasThermometer(),
      },
      settings: this.settings(),
    }),
  );

  constructor(
    private readonly options: BrewPartsOptions,
    private readonly brew: BrewPartsListener,
  ) {}

  /**
   * The brew keeps the scale that is there now, as it begins or goes on. Where one of the two
   * cups of an espresso stands on it, that counts twice until the brew stops, also once the scale
   * has come back.
   */
  public holdScale(): void {
    this.scaleLink.holdForRecording();
    this.scaleLink.doubleWeight(
      this.options.plan().oneOfTwoCups && this.isEspresso(),
    );
  }

  /** The recording goes, with all that devices have told of it so far, and that graph takes its place. */
  public replaceRecording(flow = new BrewFlow()): void {
    this.recorder.load(flow);
    this.recorder.redraw();
    this.readingPath.forget();
    this.measuredValues.clear();
  }

  /** That time of the brew has a field and is not taken yet, by whomever. */
  public wants(mark: keyof BrewPlan['wants']): boolean {
    return (
      this.options.plan().wants[mark] &&
      this.measuredValues.measured()[mark] === undefined
    );
  }

  /** The scale finds the first drip of an espresso, so nobody has to tap for it. */
  public findsFirstDrip(): boolean {
    const { clock, kind } = this.sources();
    return kind.espresso && clock === 'weight';
  }

  /** Any device of the app is connected, also one that the brew takes nothing from. */
  public hasDevice(): boolean {
    const { pressureConnected, scale, temperatureConnected } =
      this.options.app.devices;
    return !!scale() || pressureConnected() || temperatureConnected();
  }

  /** Ends all of them for good: nothing is heard, told or sent any more, and nothing runs. */
  public dispose(): void {
    this.readingPath.dispose();
    this.standingReadings?.dispose();
    this.scaleLink.dispose();
    this.machineLink.dispose();
    this.madeUpReadings?.stop();
    this.sensorLinks.dispose();
    this.clock.dispose();
  }

  /**
   * The machine that weighs the brew is lost, or the brew is about to be `over`, and it has sent
   * nothing of that: what the scale beside it has said since the start is taken, as soon as there
   * is coffee in it. Not in the wait for a shot, which begins only once the machine tells it.
   */
  public weighInItsPlace(over = false): void {
    const { awaitsShot, records } = this.options;
    if (
      records() &&
      !awaitsShot() &&
      this.readingPath.beside.canStandIn(over)
    ) {
      this.brewSources.machineUnreachable();
      this.readingPath.standIn();
    }
  }

  /** The other way round: the machine shows its shot, or sends a weight where the scale has none. */
  public leaveWeightToMachine(): void {
    if (this.readingPath.beside.standsIn()) {
      this.readingPath.standAside();
      this.brewSources.machineReachable();
    }
  }

  /** Told before its driver changes hands, see MachineMoment: nothing of it is of the next one. */
  public machineGoes(): void {
    this.machineLink.leave();
    this.weightStops.machineGoes();
    if (this.options.mode.tellsOfDevices) {
      this.brewSources.machineGoes();
    }
  }

  private settings(): DeepReadonly<ISettings> {
    return this.options.app.settings();
  }

  /** Whole ones, of the clock of the brew. */
  private seconds(): number {
    return this.clock.now().seconds;
  }

  private runs(): boolean {
    return this.clock.status().running;
  }

  private isSeries(): boolean {
    return this.options.mode.shots === 'series';
  }

  private isEspresso(): boolean {
    return this.options.plan().style === PREPARATION_STYLE_TYPE.ESPRESSO;
  }

  private hasPressureSensor(): boolean {
    const { devices, hasBluetooth } = this.options.app;
    return !hasBluetooth || devices.pressureConnected();
  }

  private hasThermometer(): boolean {
    const { devices, hasBluetooth } = this.options.app;
    return !hasBluetooth || devices.temperatureConnected();
  }

  private connected(): ConnectedForBrew {
    const { app, machine } = this.options;
    const { scaleLink } = this;
    return {
      machine: this.machineLink.chosen()?.type,
      machineAway: machine?.connection()?.connected === false,
      scale: !app.hasBluetooth || scaleLink.readsConnected(),
      scaleSilent: app.hasBluetooth && scaleLink.unheard(),
      twoWeights: scaleLink.twoWeights(),
      pressureSensor: this.hasPressureSensor(),
      thermometer: this.hasThermometer(),
      espresso: this.isEspresso(),
      barista: this.isSeries(),
    };
  }

  /** What a device tells begins a pass, or belongs to the one that has asked for it. */
  private inPass<Told extends unknown[], Result>(
    hear: (...told: Told) => Result,
  ): (...told: Told) => Result {
    const { pass } = this.options;
    return (...told) => pass(() => hear(...told));
  }

  private linkScale(): ScaleLink {
    const { devices, awaitedScale } = this.options.app;
    return new ScaleLink({
      scale: devices.scale,
      awaitedScale,
      twoScales: () => differentRoles(readSetups(this.settings())),
      commandDelay: (id) => setupValues(this.settings(), id).commandDelay,
      isSource: () => this.sources().weight === 'scale',
    });
  }

  private showStanding(): StandingReadings | undefined {
    const { isToBegin, mode } = this.options;
    return mode.tellsOfDevices
      ? new StandingReadings(
          { machine: () => this.machineLink.part(), isToBegin },
          {
            show: this.inPass((from, reading) =>
              this.readingPath.show(from, reading),
            ),
            machineAnswered: () => this.brewSources.machineAnswered(),
            machineLost: () => this.brewSources.machineLost(),
          },
        )
      : undefined;
  }

  private linkSensors(): SensorLinks {
    const { devices, logError } = this.options.app;
    return new SensorLinks(
      {
        pressureSensor: devices.pressureDevice,
        thermometer: devices.temperatureDevice,
        isSource: (sensor) => this.isSource(sensor),
        running: () => this.runs(),
        waitsForWeight: () => this.scaleLink.waits(),
        startsAt: () => this.sensorsStartAt(),
      },
      {
        pressure: this.inPass((reading) => this.readingPath.pressure(reading)),
        temperature: this.inPass((reading) =>
          this.readingPath.temperature(reading),
        ),
        standing: this.standingReadings,
        reached: this.inPass((sensor) => this.brew.sensorStarts(sensor)),
        silent: this.inPass((hint, name) =>
          this.brew.silent('pressure', hint, name),
        ),
        failed: logError,
      },
    );
  }

  private isSource(sensor: Sensor): boolean {
    const { pressure, temperature } = this.sources();
    return sensor === 'pressure'
      ? pressure === 'pressureSensor'
      : temperature === 'thermometer';
  }

  /**
   * The values from which on a sensor starts the brew: none beside a machine whose shot the app
   * starts, or that reports it.
   */
  private sensorsStartAt(): Partial<Record<Sensor, number>> {
    const { pressure, temperature } = this.triggers();
    const { pressure_threshold_bar, temperature_threshold_temp } =
      this.settings();
    return {
      pressure: pressure ? pressure_threshold_bar : undefined,
      temperature: temperature ? temperature_threshold_temp : undefined,
    };
  }

  private linkMachine(): MachineLink {
    const { app, awaitsShot, machine, mode, plan, records } = this.options;
    const { brew } = this;
    return new MachineLink(
      {
        ...app.words,
        connection: () => machine?.connection(),
        choice: () => plan().choice,
        mode,
        awaitsShot,
        records,
        hasWeighed: () => this.scaleLink.hasWeighed(),
        cup: () => this.measuredValues.measured().beverage ?? plan().beverage,
        time: () => this.timeOfNote(),
        log: app.log,
      },
      {
        frame: this.inPass((part, frame) => this.takeFrame(part, frame)),
        shotStarted: this.inPass((isFirst) => brew.shotStarted(isFirst)),
        shotBegins: this.inPass((wasToCome) => brew.shotBegins(wasToCome)),
        profile: this.inPass((profile) =>
          this.measuredValues.take({ profile }),
        ),
        shotEnded: this.inPass(() => this.takeShotEnd()),
        startsLate: this.inPass(() => brew.startsLate()),
        unreachable: this.inPass((type) => brew.unreachable(type)),
        reachable: this.inPass(() => brew.reachable()),
        lost: this.inPass(() => this.loseMachine()),
        stopTookNothing: this.inPass(() => this.brewEnd.weightStoppedNothing()),
        busy: this.inPass((key) => brew.busy(key)),
        notice: this.inPass((key, tone) => brew.notice(key, tone)),
      },
    );
  }

  /** The temperature is the one that it is set to. */
  private takeFrame(machine: BrewMachine, frame: MachineFrame): void {
    this.weightStops.nameShot(machine);
    this.brewSources.machineAnswered();
    const { targetTemperature: temperature } = frame;
    if (temperature !== undefined) {
      this.measuredValues.take({ temperature });
    }
    // What the scale has weighed goes on. A brew begun by hand has no other moment for this.
    if (frame.weight && !this.readingPath.beside.hasStoodIn()) {
      this.leaveWeightToMachine();
    }
    this.readingPath.frame(machine.type, frame);
  }

  /** With a word on it nothing more is awaited from the machine until it answers. */
  private loseMachine(): void {
    this.readingPath.beside.machineIsLost();
    this.weighInItsPlace();
    this.readingPath.lose('machine');
    if (this.options.mode.tellsOfDevices) {
      this.brewSources.machineLost();
    }
  }

  private takeShotEnd(): void {
    this.brewSources.machineAnswered();
    if (this.sources().endBy.machine) {
      this.brewEnd.machineEnded();
      this.readingPath.machineEnded();
    }
  }

  private timeOfNote(): string {
    const { seconds, milliseconds } = this.clock.now();
    return this.settings().brew_milliseconds
      ? `${seconds}.${String(milliseconds).padStart(3, '0')}`
      : `${seconds}`;
  }

  private linkWeightStops(): WeightStops {
    const { app, ignored, mode, plan, records } = this.options;
    const { brew, machineLink, scaleLink } = this;
    return new WeightStops(
      {
        machine: () => machineLink.part(),
        chosen: () => machineLink.chosen(),
        shotIsToCome: () => machineLink.shotIsToCome(),
        mayStopAt: (grams) => machineLink.mayStopAt(grams),
        mode,
        runs: () => this.runs(),
        records,
        webhook: () => this.settings().brew_by_weight_webhook,
        beverage: () => plan().beverage,
        seconds: () => this.seconds(),
        ignored,
        hasScale: () => scaleLink.inRecording(),
        weighs: () => scaleLink.weighs(),
        scaleType: () => scaleLink.type(),
        recorder: this.recorder,
      },
      {
        due: (by, grams, weight) =>
          by === 'machine' ? brew.stopIsDue(grams, weight) : app.callWebhook(),
        named: (program) => brew.named(program),
      },
    );
  }

  private linkReadingPath(): ReadingPath {
    const { awaitsShot, ignored, mode, pass, plan, records } = this.options;
    const { brew, machineLink, weightStops } = this;
    return new ReadingPath(
      {
        pass,
        mode,
        seconds: () => this.seconds(),
        runs: () => this.runs(),
        records,
        awaitsShot,
        shotIsToCome: () => machineLink.shotIsToCome(),
        style: () => plan().style,
        sources: () => this.sources(),
        ignored,
        wantsFirstDrip: () => this.wants('firstDrip'),
        dose: () => plan().dose,
        programWeight: () => weightStops.programWeight,
        machine: () => machineLink.part(),
        listening: () => machineLink.listening,
        machineHasEnded: () => this.brewEnd.machineIsDone,
        settings: () => this.settings(),
        scale: this.scaleLink,
        stops: weightStops,
        recorder: this.recorder,
      },
      {
        amount: (amount, grams) => this.measuredValues.weighed(amount, grams),
        firstDrip: (second) => brew.firstDrip(second),
        ends: (cause) => brew.ends(cause),
        notice: (key) => brew.notice(key, 'toast'),
        silent: (hint, name) => brew.silent('scale', hint, name),
        coffeeBesideLost: () => this.weighInItsPlace(),
      },
    );
  }

  private linkMeasuredValues(): MeasuredValues {
    return new MeasuredValues({
      seconds: () => this.seconds(),
      runs: () => this.runs(),
      awaitsShot: this.options.awaitsShot,
    });
  }

  /** What becomes of the readings of a browser: the same as of those of real devices. */
  private makeUpReadings(): MadeUpReadings {
    return new MadeUpReadings({
      pressure: this.inPass((reading) => {
        if (this.isSource('pressure')) {
          this.readingPath.pressure(reading);
        }
      }),
      temperature: this.inPass((reading) => {
        if (this.isSource('temperature')) {
          this.readingPath.temperature(reading);
        }
      }),
      weight: this.inPass((reading) => {
        if (this.sources().weight === 'scale') {
          this.readingPath.madeUpWeight(reading);
        }
      }),
    });
  }
}
