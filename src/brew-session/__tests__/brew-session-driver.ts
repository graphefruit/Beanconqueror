import { BrewFlow } from '../../classes/brew/brewFlow';
import { Settings } from '../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { BrewBarAction, BrewBarButtons } from '../../interfaces/brew/brew-bar';
import { IBaristamodeBrew } from '../../interfaces/brew/iBaristamodeBrew';
import { IBrew } from '../../interfaces/brew/iBrew';
import { IManageBrewParameter } from '../../interfaces/parameter/iManageBrewParameter';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { ISettings } from '../../interfaces/settings/iSettings';
import type { LiveReading } from '../../stores/brews/live-view-rules';
import { StopValues } from '../../stores/preparations/machine-rules';
import { StopProgram } from '../../stores/preparations/stop-weight-rules';
import { BrewDriver } from '../../test-utils/brew-screen-drivers';
import type {
  BrewEvent,
  BrewReading,
  BrewState,
  Measured,
  WeightStop,
} from '../brew-session';
import type { StopCause } from '../rules/machine-stop-rules';
import type { MeasureSources } from '../rules/measure-sources';
import { BaristaScreen } from './barista-screen';
import { MachineStub } from './machine-stubs';
import { NearbyDevices } from './phone-bluetooth';
import { RecordedPressure, RecordedScale } from './recorded-devices';

/** Readings of a brew, `[ms, value]` from its start: grams as the scale sent them, and bar. */
export interface Recording {
  readonly readings?: readonly (readonly number[])[];
  readonly pressure?: readonly (readonly number[])[];
}

/** A field of the form that a test fills in or reads. */
export type BrewField =
  | 'dose'
  | 'grindSize'
  | 'temperature'
  | 'note'
  | 'time'
  | 'bloomTime'
  | 'firstDrip'
  | 'waterQuantity'
  | 'beverageQuantity'
  | 'tds'
  | 'stopWeightOfSanremo'
  | 'stopWeightOfXenia'
  | 'stopWeightOfMove2';
export type TimeField = Extract<BrewField, 'time' | 'bloomTime' | 'firstDrip'>;
/** A script of a Xenia that is chosen in the form, by what lets the app run it. */
export type XeniaScript = 'start' | 'atWeight';

export interface BrewSetup {
  /** A new brew in the form, a stored one opened to edit it, or the page of the barista mode. */
  readonly mode: 'form' | 'edit' | 'barista';
  readonly style: PREPARATION_STYLE_TYPE;
  /** What differs from a new method of that style. */
  readonly method?: Partial<IPreparation>;
  readonly machine?: MachineStub;
  /** A second method, for changeMethod(), with its machine and the fields that are switched off for it. */
  readonly otherMethod?: {
    /** By default that of the first one. */
    readonly style?: PREPARATION_STYLE_TYPE;
    readonly machine?: MachineStub;
    readonly hides?: readonly (keyof IManageBrewParameter)[];
  };
  readonly scale?: RecordedScale;
  readonly pressure?: RecordedPressure;
  /** Devices the app talks to in their own bytes, where a test is about that. */
  readonly devices?: NearbyDevices;
  /** Values of the brew before, which a new one takes over as the settings say. */
  readonly before?: Partial<IBrew>;
  /** What differs from the brew that mode 'edit' opens: one of yesterday, made without a machine. */
  readonly stored?: Partial<IBrew>;
  /** The graph of that brew, which has none otherwise. */
  readonly storedGraph?: BrewFlow;
  /** A graph to compare with, as a link to a shot on Visualizer brings it. */
  readonly compareWith?: BrewFlow;
  /** What differs from the settings of a new installation. */
  readonly settings?: Partial<ISettings>;
  /** The app runs in a browser, where it makes readings up in place of the devices. */
  readonly inBrowser?: boolean;
  /** The app runs on an iPhone with VoiceOver, and in English: what is said are its texts, not their keys. */
  readonly voiceOver?: boolean;
  /** Milliseconds the phone takes to say a text; without them each is said at once. */
  readonly speaksFor?: number;
  /** Grams of coffee, typed into the form before the start. */
  readonly dose?: number;
  /** Goes on before the machine or a device has answered, so the brew is not ready yet. */
  readonly unanswered?: boolean;
  /** Milliseconds in which the form still moves out of sight once it is left; without them it is gone at once. */
  readonly closingTakes?: number;
  /** Milliseconds until a message to wait covers the app, which goes on meanwhile; without them it does so at once. */
  readonly messageTakes?: number;
}

/** "Stop when the weight no longer changes" is on, so an espresso ends once it is dry. */
export const ENDS_WHEN_DRY: Partial<ISettings> = {
  bluetooth_scale_espresso_stop_on_no_weight_change: true,
};
/** A new brew takes the values of the last one over, those that were measured too. */
export const TAKES_OVER_LAST: Partial<ISettings> = {
  manage_parameters: Object.assign(new Settings().manage_parameters, {
    set_last_coffee_brew: true,
  }),
};
/** The form has a field for the concentration, which it hides in a new installation. */
export const SHOWS_TDS: Partial<ISettings> = {
  manage_parameters: Object.assign(new Settings().manage_parameters, {
    tds: true,
  }),
};
/** A brew that stopped is saved once a countdown of four seconds has run out. */
export const SAVES_ITSELF: Partial<ISettings> = {
  brew_save_automatic_active: true,
  brew_save_automatic_active_delay: 4,
};

export interface SavedBrew<T> {
  readonly brew: T;
  /** Its graph, read from the file the brew names; undefined without one. */
  readonly flow: BrewFlow | undefined;
  /** The graph it was compared with, where that is stored with it. */
  readonly comparedWith: BrewFlow | undefined;
}

export interface BrewResult {
  /** The values of the brew now. */
  readonly brew: Readonly<IBrew>;
  /** What is recorded of it so far, in the format of the graph files. */
  readonly flow: BrewFlow;
  /** What the note gets about its machine once the brew is saved, a line each. */
  readonly machineNotes: readonly string[];
  /** What has ended its shot; null while it runs. */
  readonly stoppedBy: StopCause | null;
  /** The last of each value that the live view was given. */
  readonly live: LiveReading;
  readonly brews: readonly SavedBrew<IBrew>[];
  readonly shots: readonly SavedBrew<IBaristamodeBrew>[];
  /** The stored settings of the machine, with the lags it learned. */
  readonly machine: Readonly<Record<string, unknown>>;
  /** The stored settings of the app, with the lag its webhook learned. */
  readonly settings: Readonly<ISettings>;
  readonly toScale: readonly string[];
  /** The ids of the scales the app looked for by itself. */
  readonly scalesLookedFor: readonly string[];
  readonly toSensor: readonly string[];
  /** Commands with the time since the recording played last began. */
  readonly toMachine: readonly (readonly [ms: number, command: string])[];
  readonly messages: readonly string[];
  readonly waits: readonly string[];
  /** What a screen reader was told while the focus stayed where it was. */
  readonly said: readonly string[];
  /** What the phone said aloud: the values of the brew, and what VoiceOver is given to say. */
  readonly spoken: readonly string[];
  /** What it is saying at this moment. */
  readonly saying: string | undefined;
  /** How often the phone has vibrated. */
  readonly vibrations: number;
  /** The app keeps the screen on. */
  readonly screenStaysOn: boolean;
  /** The uuids of the shots sent to Visualizer. */
  readonly uploads: readonly string[];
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
  /** The page of the barista mode, where that is open. */
  readonly barista: BaristaScreen;
  open(setup: BrewSetup): Promise<void>;
  /** What the bar at the foot of the form offers. */
  buttons(): BrewBarButtons;
  /** What a screen reader calls the main button of the bar. */
  mainName(): string;
  /** Taps a button, "Save" also at the top of the form, and waits as long as the app asks to. */
  press(action: BrewBarAction): Promise<void>;
  /** Taps a button, whatever the app then shows. */
  tap(action: BrewBarAction): Promise<void>;
  /** The button of the bar that has the focus of the keyboard and of a screen reader. */
  focused(): BrewBarAction | undefined;
  /** Types into a field of the form and leaves it. */
  enter(field: BrewField, text: string): Promise<void>;
  /** Picks a time in the dialog of its field. */
  enterTime(field: TimeField, seconds: number): Promise<void>;
  /** What a field shows. */
  shown(field: BrewField): Promise<string>;
  /** Chooses a script by its number at once, 0 for none, and gives the form a moment to follow. */
  chooseScript(script: XeniaScript, id: number): Promise<void>;
  /** The script that is chosen, as the form names it. */
  shownScript(script: XeniaScript): string;
  /** The form shows the text with this key. */
  shows(key: string): boolean;
  /** Chooses the other method, or the first one again, whose machine then has a second to connect, or so many ms. */
  changeMethod(connectsFor?: number): Promise<void>;
  /** How the machine of the method stands, as far as what runs the brew knows it; undefined where it has none. */
  machineIs(): 'looked for' | 'there' | 'away' | undefined;
  /** Taps "Connect again" at a machine that is out of reach; the form goes on meanwhile. */
  connectMachineAgain(): Promise<void>;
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
  /** The system holds the app in the background: the time goes on, but no timer runs and no device is heard. */
  sleep(ms: number): Promise<void>;
  /** Another screen uses the machine beside the brew, as its page does, until the returned function is called. */
  shareMachine(): () => void;
  /** Waits for one of the messages that the app has to load before it can show them. */
  waitForMessage(message: string): Promise<void>;
  /** A search for a scale that the app has opened closes with it. */
  connectScale(scale: RecordedScale): Promise<void>;
  disconnectScale(): Promise<void>;
  answerSaveCountdown(role: 'cancel' | 'save'): Promise<void>;
  /** How the user answers what the app asks from now on; "yes" before that. */
  answerQuestions(answer: 'yes' | 'no'): void;
  /** Opens the page of the machine over the barista mode, also over a running shot. */
  openMachinePage(): Promise<void>;
  /** Sets a program on that page. */
  setProgram(program: StopProgram, values: Partial<StopValues>): Promise<void>;
  closeMachinePage(): Promise<void>;
  /** The phone has no room left for the shots, or for the files with their graphs. */
  failStoring(what: 'shots' | 'graphs'): void;
  /** The phone is that slow to store something from now on. */
  storeSlowly(ms: number): void;
  /** The live view lies over the form. */
  liveViewOpen(): boolean;
  /**
   * Closes the live view, which opens with the start; the brew goes on in the
   * form. After a stop the view may be gone by itself, and this does nothing.
   */
  closeLiveView(): Promise<void>;
  /** Taps the button that takes the concentration from the refractometer. */
  askRefractometer(): Promise<void>;
  /** Taps the pressure in the form, which says that this sets its sensor to zero. */
  tapPressure(): Promise<void>;
  /** Takes back the shot that was imported. */
  undoImport(): Promise<void>;
  /** Tells that only one of the two cups of an espresso is on the scale. */
  weighOneOfTwoCups(): Promise<void>;
  /** The phone shows another app, or this one again. */
  showApp(shown: boolean): Promise<void>;
  /** Taps twice with two fingers, which VoiceOver hands to the app. */
  magicTap(): Promise<void>;
  /** Presses the back button of the phone. */
  pressBack(): Promise<void>;
  /** The system opens the app with a link, as from an NFC tag or the widget. */
  openLink(link: string): Promise<void>;
  /**
   * Goes back, also in the middle of a brew. What the app asks before it is
   * answered as answerQuestions() says, and with a "no" the user stays. The
   * clock and the devices go on, and so does result().
   */
  leave(): Promise<void>;
  /**
   * What goes on by itself: timers with the place that started them, and
   * events the app listens to. Nothing a few seconds after leaving.
   */
  running(): readonly string[];
  /** A message to wait covers the app. */
  isCovered(): boolean;
  /** Who measures the brew, as a view shows it. */
  sources(): MeasureSources;
  /** All that is measured at this moment, as a view reads it that opens in the middle. */
  reading(): BrewReading;
  /** Each change of that since the brew was opened. */
  readings(): readonly BrewReading[];
  /** What devices have measured of the brew, as a view shows it: the same object while nothing changes. */
  measured(): Measured;
  /** Where the brew stands, as a view shows it. */
  state(): BrewState;
  /** Where the app ends its shot, as a view shows it. */
  stopsAt(): WeightStop | null;
  /** What a view was told of the brew since that was opened, in turn. */
  events(): readonly BrewEvent[];
  /** Somebody who listens asks for it the moment that he hears of the next such event. */
  askAt(kind: BrewEvent['kind'], action: 'finish' | 'reset'): void;
  /**
   * The fields of the brew that are written from now on by what runs it, and not by the form,
   * to which they belong: there have to be none. The list goes on with the brew.
   */
  writtenPastForm(): readonly string[];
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
  return new BrewDriver();
}
