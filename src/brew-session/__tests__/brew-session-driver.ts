import { BrewFlow } from '../../classes/brew/brewFlow';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { BrewBarAction, BrewBarButtons } from '../../interfaces/brew/brew-bar';
import { IBaristamodeBrew } from '../../interfaces/brew/iBaristamodeBrew';
import { IBrew } from '../../interfaces/brew/iBrew';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { ISettings } from '../../interfaces/settings/iSettings';
import { StopValues } from '../../stores/preparations/machine-rules';
import { StopProgram } from '../../stores/preparations/stop-weight-rules';
import { MachineStub } from './machine-stubs';
import { NearbyDevices } from './phone-bluetooth';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import { RenderedBrewDriver } from './rendered-brew-driver';

/** Readings of a brew, `[ms, value]` from its start: grams as the scale sent them, and bar. */
export interface Recording {
  readonly readings?: readonly (readonly number[])[];
  readonly pressure?: readonly (readonly number[])[];
}

export interface BrewSetup {
  /** A new brew in the form, a stored one opened to edit it, or the page of the barista mode. */
  readonly mode: 'form' | 'edit' | 'barista';
  readonly style: PREPARATION_STYLE_TYPE;
  /** What differs from a new method of that style. */
  readonly method?: Partial<IPreparation>;
  /** A second method, for changeMethod(). */
  readonly otherMethod?: {
    /** By default that of the first one. */
    readonly style?: PREPARATION_STYLE_TYPE;
  };
  readonly machine?: MachineStub;
  readonly scale?: RecordedScale;
  readonly pressure?: RecordedPressure;
  /** Devices the app talks to in their own bytes, where a test is about that. */
  readonly devices?: NearbyDevices;
  /** Values of the brew before, which a new one takes over as the settings say. */
  readonly before?: Partial<IBrew>;
  /** What differs from the settings of a new installation. */
  readonly settings?: Partial<ISettings>;
  /** The app runs in a browser, where it makes readings up in place of the devices. */
  readonly inBrowser?: boolean;
  /** Grams of coffee, typed into the form before the start. */
  readonly dose?: number;
  /** Goes on before the machine or a device has answered, so the brew is not ready yet. */
  readonly unanswered?: boolean;
}

/** "Stop when the weight no longer changes" is on, so an espresso ends once it is dry. */
export const ENDS_WHEN_DRY: Partial<ISettings> = {
  bluetooth_scale_espresso_stop_on_no_weight_change: true,
};

export interface SavedBrew<T> {
  readonly brew: T;
  /** Its graph, read from the file the brew names; undefined without one. */
  readonly flow: BrewFlow | undefined;
}

export interface BrewResult {
  /** The values of the brew now. */
  readonly brew: Readonly<IBrew>;
  /** What is recorded of it so far, in the format of the graph files. */
  readonly flow: BrewFlow;
  readonly brews: readonly SavedBrew<IBrew>[];
  readonly shots: readonly SavedBrew<IBaristamodeBrew>[];
  /** The stored settings of the machine, with the lags it learned. */
  readonly machine: Readonly<Record<string, unknown>>;
  /** The stored settings of the app, with the lag its webhook learned. */
  readonly settings: Readonly<ISettings>;
  readonly toScale: readonly string[];
  readonly toSensor: readonly string[];
  /** Commands with the time since the recording played last began. */
  readonly toMachine: readonly (readonly [ms: number, command: string])[];
  readonly messages: readonly string[];
  readonly waits: readonly string[];
  readonly said: readonly string[];
  /** How often the phone has vibrated. */
  readonly vibrations: number;
  /** Ids of the dialogs that were opened. */
  readonly dialogs: readonly string[];
  /** The form closed itself. */
  readonly closed: boolean;
}

/**
 * Drives a whole brew from the outside: devices, settings, readings over time
 * and taps go in; the brew, the commands to the devices and the messages come
 * out. A test knows nothing of what is in between, so it stays the same when
 * the parts that run the brew are built anew; only the driver changes.
 */
export interface BrewSessionDriver {
  open(setup: BrewSetup): Promise<void>;
  /** What the bar at the foot of the form offers. */
  buttons(): BrewBarButtons;
  /** Taps a button and waits as long as the app asks to. */
  press(action: BrewBarAction): Promise<void>;
  /** Taps a button, whatever the app then shows. */
  tap(action: BrewBarAction): Promise<void>;
  /**
   * Plays the readings between `from` and `to`; the clock runs with them, and
   * those of `devices` it has none of go on reporting what they last had.
   */
  play(
    recording: Recording,
    part?: { readonly from?: number; readonly to?: number },
  ): Promise<void>;
  /** Lets time pass; connected devices go on reporting what they last had. */
  wait(ms: number): Promise<void>;
  /** Enters the time of the first drip into its field of the form. */
  enterFirstDrip(seconds: number): Promise<void>;
  /** Another screen uses the machine beside the brew, as its page does, until the returned function is called. */
  shareMachine(): () => void;
  connectScale(scale: RecordedScale): Promise<void>;
  disconnectScale(): Promise<void>;
  answerSaveCountdown(role: 'cancel' | 'save'): Promise<void>;
  /** Opens the page of the machine over the barista mode, also over a running shot. */
  openMachinePage(): Promise<void>;
  /** Sets a program on that page. */
  setProgram(program: StopProgram, values: Partial<StopValues>): Promise<void>;
  closeMachinePage(): Promise<void>;
  /** The user answers the next question of the app with no, and others with yes. */
  refuseNextQuestion(): void;
  /** Chooses the other method, and the first one again. */
  changeMethod(): Promise<void>;
  /** Closes the live view, which opens with the start; the brew goes on in the form. */
  closeLiveView(): Promise<void>;
  /** Taps the button that takes the concentration from the refractometer. */
  askRefractometer(): Promise<void>;
  /** The phone shows another app, or this one again. */
  showApp(shown: boolean): Promise<void>;
  /**
   * Goes back, also in the middle of a brew; a question about it is answered
   * with yes. The clock and the devices go on, and so does result().
   */
  leave(): Promise<void>;
  /**
   * What goes on by itself: timers with the place that started them, and
   * events the app listens to. Nothing a few seconds after leaving.
   */
  running(): readonly string[];
  /** What has come out up to now. */
  result(): BrewResult;
  /**
   * Leaves the brew and ends the test. Returns what went wrong without a word
   * to the user: logged errors, and what still goes on a few seconds later.
   */
  close(): Promise<readonly string[]>;
}

/** The driver of what runs a brew today. */
export function brewSessionDriver(): BrewSessionDriver {
  return new RenderedBrewDriver();
}
