import { inject, Injectable } from '@angular/core';

import type { IBrewCoordinates } from '../../../interfaces/brew/iBrewCoordinates';
import type { BeanPartWeight } from '../../../stores/brews/brew-bean-form-rules';
import type {
  DraftField,
  DraftValues,
  FieldContent,
} from '../../../stores/brews/brew-draft';
import type {
  BrewEntry,
  ChosenReference,
} from '../../../stores/brews/brew-entry';
import type { Undos } from '../../../stores/brews/brew-entry-held';
import {
  addedBean,
  chosenBean,
  chosenMethod,
  chosenMill,
  chosenSource,
  removedBean,
  withChosen,
  withoutChoice,
  type Choice,
} from '../../../stores/brews/brew-entry-held-choice-rules';
import {
  begunAnew,
  takenBack,
  withEmptied,
  withShotTaken,
} from '../../../stores/brews/brew-entry-held-rules';
import {
  clocked,
  entered,
  stepped,
  typed,
  weighedBean,
  withParams,
  withStartStopTaken,
  withStopAgain,
  withSuggestion,
  withTarget,
  withWebhookGrams,
} from '../../../stores/brews/brew-entry-held-value-rules';
import type { BrewMarks } from '../../../stores/brews/brew-entry-rules';
import { withClocks } from '../../../stores/brews/brew-entry-save-rules';
import {
  timeIn,
  type TypedField,
} from '../../../stores/brews/field-text-rules';
import type { GrindStep } from '../../../stores/brews/grind-step-rules';
import type { ShotImport } from '../../../stores/brews/shot-import-rules';
import type { MachineParams } from '../machines/machine-face';
import { BrewEntryState } from './brew-entry-state';
import type { ClockField, ClockPress } from './told';

/**
 * All that somebody can do with the brew of a form, each by one rule. What opens a chooser or a
 * sheet brings its answer here; it opens nothing and tells nobody. What cannot be done while a
 * brew is under way says false then, and the brew stays as it is.
 */
@Injectable()
export class BrewEntryEditor {
  private readonly state = inject(BrewEntryState);

  /** What was typed into a field, as that is left; `bean` says which of several has it. */
  public type(field: TypedField, text: string, bean?: number): void {
    this.state.change((held, sources) =>
      typed(held, { field, text, bean }, sources),
    );
  }

  /** What was chosen for a field, or handed over by a device. */
  public put(
    field: DraftField,
    content: FieldContent,
    by: 'own' | 'measured' = 'own',
  ): void {
    this.state.change((held, sources) =>
      entered(held, { field, content, by }, sources),
    );
  }

  /** One of the choices below, by its name. */
  public choose(choice: Choice): boolean {
    return this.state.change((held, sources) =>
      withChosen(held, choice, sources),
    );
  }

  /** In the place of the first bean, or of another one of several. */
  public chooseBean(uuid: string, at = 0): boolean {
    return this.state.change((held, sources) =>
      chosenBean(held, uuid, at, sources),
    );
  }

  public addBean(uuid: string): boolean {
    return this.state.change((held, sources) => addedBean(held, uuid, sources));
  }

  public removeBean(at: number): boolean {
    return this.state.change((held, sources) => removedBean(held, at, sources));
  }

  public weighBean(at: number, key: BeanPartWeight, grams: number): void {
    this.state.change((held) => weighedBean(held, at, key, grams));
  }

  public chooseMethod(uuid: string): boolean {
    return this.state.change((held, sources) =>
      chosenMethod(held, uuid, sources),
    );
  }

  /** Without burrs it is ground with those that are in the grinder. */
  public chooseMill(mill: string, mill_burr?: string): boolean {
    const chosen: Pick<DraftValues, 'mill' | 'mill_burr'> = { mill, mill_burr };
    return this.state.change((held, sources) =>
      chosenMill(held, chosen, sources),
    );
  }

  /** Another earlier brew that the values come from. */
  public chooseSource(brew: object): boolean {
    return this.state.change((held, sources) =>
      chosenSource(held, brew, sources),
    );
  }

  /** Takes the last bean, method, grinder or source back. */
  public undoChoice(): boolean {
    return this.state.change(withoutChoice);
  }

  /** What a field could have got with the last choice. */
  public takeSuggestion(field: DraftField): void {
    this.state.change((held) => withSuggestion(held, field));
  }

  public step(by: GrindStep): void {
    this.state.change((held, sources) => stepped(held, by, sources));
  }

  /** The weight that ends the shot, or the water of a filter. */
  public setTarget(text: string): void {
    this.state.change((held, sources) => withTarget(held, text, sources));
  }

  /** The weight to be had for the machine in the place of one that was typed. */
  public takeStartStop(): void {
    this.state.change(withStartStopTaken);
  }

  /** The machine is stopped at a weight again, after that was switched off. */
  public stopAgain(): void {
    this.state.change(withStopAgain);
  }

  /** What was chosen in the sheet of the machine. */
  public setParams(params: MachineParams[keyof MachineParams]): void {
    this.state.change((held, sources) => withParams(held, params, sources));
  }

  /** 0 for the weight of its settings. */
  public setWebhookGrams(grams: number): void {
    this.edit((entry) => withWebhookGrams(entry, grams));
  }

  public setOneOfTwoCups(oneOfTwoCups: boolean): void {
    this.edit((entry) => ({ ...entry, oneOfTwoCups }));
  }

  /** The time of the brew in unix seconds; undefined for that of saving. */
  public setTime(at: number | undefined): void {
    this.edit((entry) => ({ ...entry, at }));
  }

  public setReference(reference: ChosenReference | undefined): void {
    this.edit((entry) => ({ ...entry, reference }));
  }

  public mark(as: keyof BrewMarks, isOn: boolean): void {
    this.edit((entry) => ({ ...entry, [as]: isOn }));
  }

  /** Found while the form is open already; nobody has entered it. */
  public setPlace(place: IBrewCoordinates): void {
    this.edit((entry) => ({ ...entry, place }));
  }

  /** The list of the photos was changed in place, so somebody has to say it. */
  public photosChanged(): void {
    this.edit((entry) => ({ ...entry }));
  }

  /** A key of the clock beside a time, which counts on from what stands there. */
  public pressClock(field: ClockField, press: ClockPress): void {
    const { clocks, shown } = this.state;
    clocks.press(field, press, timeIn(field, shown().values));
    if (press !== 'start') {
      const time = press === 'reset' ? undefined : clocks.now(field);
      this.state.change((held) => clocked(held, field, time));
    }
  }

  /** A shot of the machine; `bean` is the one it names. */
  public takeShot(shot: ShotImport, bean?: string): boolean {
    return this.state.change((held, sources) =>
      withShotTaken(held, shot, bean, sources),
    );
  }

  /** Leaves out all that was filled in from an earlier brew. */
  public emptyPrefilled(): void {
    this.state.change(withEmptied);
  }

  /** Gives the brew up for a new one. Its clocks stand then, each at the time that it had. */
  public beginAnew(): boolean {
    const { clocks } = this.state;
    const isGivenUp = this.state.change((held, sources) => {
      const entry = withClocks(held.entry, clocks.running());
      return begunAnew({ ...held, entry }, crypto.randomUUID(), sources);
    });
    if (isGivenUp) {
      clocks.reset();
    }
    return isGivenUp;
  }

  /** "Undo" of anything but a choice. False also where there is nothing to take back. */
  public takeBack(what: keyof Undos): boolean {
    return this.state.change((held, sources) => takenBack(held, what, sources));
  }

  private edit(change: (entry: BrewEntry) => BrewEntry): void {
    this.state.change((held) => ({
      held: { ...held, entry: change(held.entry) },
    }));
  }
}
