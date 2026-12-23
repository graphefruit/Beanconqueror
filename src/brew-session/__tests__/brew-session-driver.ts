import { BrewFlow } from '../../classes/brew/brewFlow';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { BrewBarAction, BrewBarButtons } from '../../interfaces/brew/brew-bar';
import { IBaristamodeBrew } from '../../interfaces/brew/iBaristamodeBrew';
import { IBrew } from '../../interfaces/brew/iBrew';
import { IManageBrewParameter } from '../../interfaces/parameter/iManageBrewParameter';
import { ISettings } from '../../interfaces/settings/iSettings';
import { MachineStub } from './machine-stubs';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import { RenderedBrewDriver } from './rendered-brew-driver';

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
  | 'tds';

export interface BrewSetup {
  /** A new brew in the form, or the page of the barista mode. */
  readonly mode: 'form' | 'barista';
  readonly style: PREPARATION_STYLE_TYPE;
  readonly machine?: MachineStub;
  /** A second method, for changeMethod(), with its machine and the fields that are switched off for it. */
  readonly otherMethod?: {
    readonly machine?: MachineStub;
    readonly hides?: readonly (keyof IManageBrewParameter)[];
  };
  readonly scale?: RecordedScale;
  readonly pressure?: RecordedPressure;
  /** Values of the brew before, which a new one takes over as the settings say. */
  readonly before?: Partial<IBrew>;
  /** A graph to compare with, as a link to a shot on Visualizer brings it. */
  readonly compareWith?: BrewFlow;
  /** What differs from the settings of a new installation. */
  readonly settings?: Partial<ISettings>;
  /** The app runs in a browser, where it makes readings up in place of the devices. */
  readonly inBrowser?: boolean;
  /** The app runs on an iPhone with VoiceOver, and in English: what is said are its texts, not their keys. */
  readonly voiceOver?: boolean;
  /** Grams of coffee, typed into the form before the start. */
  readonly dose?: number;
  /** Milliseconds in which the form still moves out of sight once it is left; without them it is gone at once. */
  readonly closingTakes?: number;
}

/** "Stop when the weight no longer changes" is on, so an espresso ends once it is dry. */
export const ENDS_WHEN_DRY: Partial<ISettings> = {
  bluetooth_scale_espresso_stop_on_no_weight_change: true,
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
  readonly brews: readonly SavedBrew<IBrew>[];
  readonly shots: readonly SavedBrew<IBaristamodeBrew>[];
  /** The stored settings of the machine, with the lags it learned. */
  readonly machine: Readonly<Record<string, unknown>>;
  readonly toScale: readonly string[];
  readonly toSensor: readonly string[];
  /** Commands with the time since the recording played last began. */
  readonly toMachine: readonly (readonly [ms: number, command: string])[];
  readonly messages: readonly string[];
  readonly waits: readonly string[];
  /** What a screen reader was told while the focus stayed where it was. */
  readonly said: readonly string[];
  /** What the phone said aloud: the values of the brew, and what VoiceOver is given to say. */
  readonly spoken: readonly string[];
  /** How often the phone has vibrated. */
  readonly vibrations: number;
  /** The app keeps the screen on. */
  readonly screenStaysOn: boolean;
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
  /** Taps a button, "Save" also at the top of the form, and waits as long as the app asks to. */
  press(action: BrewBarAction): Promise<void>;
  /** Taps a button, whatever the app then shows. */
  tap(action: BrewBarAction): Promise<void>;
  /** The button of the bar that has the focus of the keyboard and of a screen reader. */
  focused(): BrewBarAction | undefined;
  /** Types into a field of the form and leaves it. */
  enter(field: BrewField, text: string): Promise<void>;
  /** Picks the time of the brew in the dialog of its field. */
  enterTime(seconds: number): Promise<void>;
  /** What a field shows. */
  shown(field: BrewField): Promise<string>;
  /** Chooses the other method, whose machine then has a second to connect. */
  changeMethod(): Promise<void>;
  /** Plays the readings between `from` and `to`; the clock runs with them. */
  play(
    recording: Recording,
    part?: { readonly from?: number; readonly to?: number },
  ): Promise<void>;
  /** Lets time pass; connected devices go on reporting what they last had. */
  wait(ms: number): Promise<void>;
  /** The system holds the app in the background: the time goes on, but no timer runs and no device is heard. */
  sleep(ms: number): Promise<void>;
  connectScale(scale: RecordedScale): Promise<void>;
  disconnectScale(): Promise<void>;
  answerSaveCountdown(role: 'cancel' | 'save'): Promise<void>;
  /** How the user answers what the app asks from now on; "yes" before that. */
  answerQuestions(answer: 'yes' | 'no'): void;
  /** Taps twice with two fingers, which VoiceOver hands to the app. */
  magicTap(): Promise<void>;
  /** Presses the back button of the phone. */
  pressBack(): Promise<void>;
  /** The system opens the app with a link, as from an NFC tag or the widget. */
  openLink(link: string): Promise<void>;
  /**
   * Goes back with the button at the top, also in the middle of a brew; the
   * clock and the devices go on, and so does result().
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
