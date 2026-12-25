import type { InputSignal, OutputEmitterRef, Type } from '@angular/core';

import type { BrewState } from '../../../brew-session/brew-session';
import type { XeniaChoice } from '../../../brew-session/machines/xenia';
import type { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import type { BrewBarLabel } from '../../../interfaces/brew/brew-bar';
import type { Sentence } from '../../../interfaces/i18n/sentence';
import type { IGaggimateParams } from '../../../interfaces/preparationDevices/gaggimate/iGaggimateParams';
import type { IGaggiuinoParams } from '../../../interfaces/preparationDevices/gaggiuino/iGaggiuinoParams';
import type { IMeticulousParams } from '../../../interfaces/preparationDevices/meticulous/iMeticulousParams';
import type { IMove2Params } from '../../../interfaces/preparationDevices/move2/iMove2Params';
import type { ISanremoYOUParams } from '../../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import type { BrewEntry } from '../../../stores/brews/brew-entry';
import type { DeviceWords } from '../../../stores/brews/device-text';
import type { ChosenStop } from '../../../stores/preparations/stop-weight-rules';

/**
 * What a kind of machine brings into the form of a brew. Each has a folder of its own here
 * and one entry in MACHINE_FACES; the form, its plate and the rules of the choice ask that
 * list and name no machine.
 */

/** What a brew stores of its choice at each kind of machine. */
export interface MachineParams {
  readonly [PreparationDeviceType.SANREMO_YOU]: ISanremoYOUParams;
  readonly [PreparationDeviceType.METICULOUS]: IMeticulousParams;
  readonly [PreparationDeviceType.XENIA]: XeniaChoice;
  readonly [PreparationDeviceType.MOVE2]: IMove2Params;
  readonly [PreparationDeviceType.GAGGIUINO]: IGaggiuinoParams;
  readonly [PreparationDeviceType.GAGGIMATE]: IGaggimateParams;
}

/** What a machine has told of itself. */
export interface MachineTold {
  /** As in MachineConnection: undefined while it is looked for. */
  readonly connected: boolean | undefined;
  /**
   * Its profiles, scripts or places by what a brew stores of them, each with its name.
   * Undefined as long as nobody knows them, also where it has answered without them.
   */
  readonly names?: ReadonlyMap<string | number, string>;
}

/** The machine and the brew at it, as far as its row and its sheet go by them. */
export interface MachineFacts extends MachineTold {
  /** Where the brew stands: once its shot is over, its row says how that was made. */
  readonly phase: BrewState['phase'];
  /** What the brew before had chosen is not there any more, see isChoiceGone(). */
  readonly isGone: boolean;
  /** Without a scale the app stops nothing at a weight. */
  readonly isWeighed: boolean;
  readonly stopFrom?: BrewEntry['stopFrom'];
  /** Nothing can happen at the first drip in a brew that has no field for it. */
  readonly hasFirstDrip: boolean;
}

/** The weight that the app stops a shot at, as the settings of a machine hold it. */
export interface MachineStop<P> {
  /**
   * Whole, as the tick "Brew by weight" of a Xenia belongs to it; 0 g is off. Undefined
   * where the app stops nothing with this choice.
   */
  readonly now: ChosenStop | undefined;
  /** The settings with another one; what that leaves out stays as it is. */
  readonly write: (stop: ChosenStop) => P;
}

/** What is chosen at a machine, and what that does. */
export interface ChosenLine {
  /** "Control · P1" */
  readonly title: Sentence;
  /** "The app stops at 36 g", or '' where there is nothing to say of it. */
  readonly below: Sentence;
}

/** The row of a machine in the card "Brewing". */
export interface MachineLine extends ChosenLine {
  /** How the machine stands: "on", "not reachable"; '' while nobody looks for it. */
  readonly state: string;
  readonly warn: boolean;
  /** All of it as a screen reader says it. */
  readonly said: string;
}

/** What a key in the sheet of a machine asks of whoever has opened it. */
export type MachineErrand = 'connect' | 'import' | 'profiles' | 'temperatures';

/** It gets the choice and tells the one that somebody has made; it stores nothing itself. */
export interface MachineSheet<P> {
  readonly params: InputSignal<P>;
  readonly at: InputSignal<MachineFacts>;
  /** From the tap on "Start" on. */
  readonly readonly: InputSignal<boolean>;
  readonly changed: OutputEmitterRef<P>;
  readonly asked: OutputEmitterRef<MachineErrand>;
}

/** All but the sheet is pure. */
export interface MachineFace<P> {
  /**
   * What a brew begins with, from what an earlier one had there. Asked once more when the
   * machine has answered: what it does not have any more goes. Undefined as long as a brew
   * has nothing of the machine.
   */
  readonly first: (taken: P | undefined, told: MachineTold) => P | undefined;
  /** Left out for a machine that ends its shots itself. */
  readonly stop?: (params: P) => MachineStop<P>;
  /** Of a machine that is there: machineView() has the words for one that is not. */
  readonly line: (
    params: P,
    at: MachineFacts,
    words: DeviceWords,
  ) => ChosenLine;
  /** What a shot is started with, for the title of the live view: "P1". */
  readonly program?: (
    params: P,
    at: MachineFacts,
    words: DeviceWords,
  ) => string | undefined;
  /** What stands on "Start" in place of that: "Start P1", "Start place 12". */
  readonly startWord?: (
    params: P,
    at: MachineFacts,
  ) => BrewBarLabel | undefined;
  readonly sheet?: () => Promise<Type<MachineSheet<P>>>;
}

/** As long as a machine has no row in the form, its face is only what a brew begins with. */
export type MachineFaces = {
  readonly [K in keyof MachineParams]: Pick<
    MachineFace<MachineParams[K]>,
    'first'
  > &
    Partial<MachineFace<MachineParams[K]>>;
};
