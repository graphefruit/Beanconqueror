import { DestroyRef, ElementRef, signal, type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import type { Measured } from '../../../../brew-session/brew-session';
import { storedBrewTexts } from '../../../../brew-session/rules/brewSuggestions';
import {
  kitchen,
  Kitchen,
  NEW,
  sourcesOf,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { shotWith } from '../../../../stores/brews/__tests__/played-brew';
import type { DraftField } from '../../../../stores/brews/brew-draft';
import type { BrewWay } from '../../../../stores/brews/brew-entry-open-rules';
import { brewRef } from '../../../../stores/brews/brew-prefill-index';
import {
  fieldText,
  type TypedField,
} from '../../../../stores/brews/field-text-rules';
import { StandInMachine } from '../../../../test-utils/stand-in-machine';
import { StandInSession } from '../../../../test-utils/stand-in-session';
import { BrewEntryEditor } from '../brew-entry-editor';
import { BrewEntryState } from '../brew-entry-state';
import { BrewFormChange } from '../brew-form-change';
import { BrewFormSources, FormSources } from '../brew-form-sources';
import { BurrInstalling } from '../burr-installing';
import { FormFocus } from '../form-focus';

type Settings = ReturnType<FormSources['settings']>;

/** For a sheet on a brew without its page: a choice is made at once, and nobody is told. */
export function provideQuietChoices(): Provider[] {
  return [
    { provide: ElementRef, useValue: new ElementRef(document.body) },
    { provide: BurrInstalling, useValue: { tell: () => undefined } },
    { provide: FormFocus, useValue: { leadTo: () => undefined } },
    { provide: ModalController, useValue: {} },
    {
      provide: BrewFormChange,
      useValue: { told: () => undefined, wouldBe: () => undefined },
    },
  ];
}

/** What the rules ask, from a kitchen in place of the stores; times have tenths. */
export function formSources(
  stored: Kitchen,
  settings: Partial<Settings> = {},
): FormSources {
  const { curveOf, ...choice } = sourcesOf(stored);
  const inUse = { ...stored.settings, ...settings } as Settings;
  return {
    settings: signal(inUse),
    choice: signal({ ...choice, settings: inUse }),
    curveOf,
    brewsOf: (method) =>
      stored.brews.filter((brew) => brew.method_of_preparation === method),
    brewsWithBean: (bean) => stored.brews.filter((brew) => brew.bean === bean),
    brewOf: (uuid) => stored.brews.find((brew) => brewRef(brew).brew === uuid),
    millUsage: () => new Map(),
    equipment: signal({ waters: [], vessels: [] }),
    beanUsageOf: () => undefined,
    textsOf: (field) => storedBrewTexts(stored.brews, field),
    writing: signal({ language: 'de', msDigits: 1, grindAsNumber: false }),
    pace: signal({ tickMs: 1000, withMilliseconds: false }),
  };
}

/** The brew of a form on a stand-in for its session and its machine, without page and parts. */
export class HeldBrew {
  public readonly session = new StandInSession();
  public readonly machine = new StandInMachine();
  public readonly state: BrewEntryState;
  public readonly editor: BrewEntryEditor;
  /** What is still typed in as the brew begins. */
  public beforeStart: () => void = () => undefined;

  constructor(
    way: BrewWay = NEW,
    stored: Kitchen = kitchen(),
    settings: Partial<Settings> = {},
  ) {
    TestBed.configureTestingModule({
      providers: [
        { provide: BrewFormSources, useValue: formSources(stored, settings) },
        BrewEntryState,
        BrewEntryEditor,
      ],
    });
    this.state = TestBed.inject(BrewEntryState);
    this.editor = TestBed.inject(BrewEntryEditor);
    TestBed.inject(DestroyRef).onDestroy(() => this.session.dispose());
    this.state.follow(this.session, this.machine, () => this.beforeStart());
    this.state.open(way);
  }

  /** What stands in a field: '' for nothing, in whose place a dash is. */
  public text(field: TypedField): string {
    return fieldText(field, this.state.shown(), this.state.writing());
  }

  public texts(...fields: TypedField[]): string[] {
    return fields.map((field) => this.text(field));
  }

  /** Where a value comes from, see ShownFrom. */
  public from(field: DraftField): string {
    return this.state.shown().from[field];
  }

  /** The devices have measured this by now. */
  public measures(measured: Measured): void {
    this.session.measured.update((before) => ({ ...before, ...measured }));
  }

  /** A whole shot, from the tap on "Start" to its end. */
  public brews(measured: Measured): void {
    this.session.start();
    this.measures(measured);
    this.session.stop();
  }

  /** "Undo" of a reset, as a message and the menu offer it. */
  public undoesReset(): boolean {
    return this.editor.takeBack('reset');
  }
}

export { shotWith };
