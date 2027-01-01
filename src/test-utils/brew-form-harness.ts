import { Provider, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { BrewSurroundings } from '../brew-session/__tests__/brew-surroundings';
import { RecordedScale } from '../brew-session/__tests__/recorded-devices';
import { RenderedDialogs } from '../brew-session/__tests__/rendered-dialogs';
import { Bean } from '../classes/bean/bean';
import { Brew } from '../classes/brew/brew';
import { Mill } from '../classes/mill/mill';
import { Preparation } from '../classes/preparation/preparation';
import { Settings } from '../classes/settings/settings';
import { StorageClass } from '../classes/storageClass';
import { Vessel } from '../classes/vessel/vessel';
import { Water } from '../classes/water/water';
import { loadUplot } from '../components/brews/graph/uplot-renderer';
import { CHOSEN_ROLE } from '../components/ui/choice-sheet/choice-sheet.component';
import { IBrew } from '../interfaces/brew/iBrew';
import { IntentHandlerService } from '../services/intentHandler/intent-handler.service';
import { UIBeanStorage } from '../services/uiBeanStorage';
import { UIBrewHelper } from '../services/uiBrewHelper';
import { UIBrewStorage } from '../services/uiBrewStorage';
import { UIHelper } from '../services/uiHelper';
import { UIPreparationStorage } from '../services/uiPreparationStorage';
import { jsonCopy } from '../stores/core/read-only';
import type { BrewFormFields } from './brew-form-fields';
import type { BrewFormPage } from './brew-form-page';
import { BrewFields, BrewForm } from './brew-screen-drivers';
import { advance } from './fake-clock';
import { tap } from './tap';

/** The form builds itself over fewer frames, and takes fewer reports of a device to connect it. */
const FRAMES_TO_OPEN = 60;
const REPORTS_TO_OPEN = 60;
/** The timers show a stored time a moment after the form has filled itself in. */
const TIMES_SHOWN_MS = 600;
/** The app waits a little between the steps of saving, and between two commands to a scale. */
const SAVING_MS = 1000;
const RESET_MS = 1000;
/** What the app does only once after a brew was left is over by then. */
const AFTERWARDS_MS = 6000;
/** Scales report about ten times a second. */
const REPORT_EVERY_MS = 100;

/** What is stored when the form opens. */
export interface StoredForBrewing {
  readonly settings: Settings;
  readonly beans: readonly Bean[];
  readonly preparations: readonly Preparation[];
  readonly mills: readonly Mill[];
  readonly brews?: readonly Brew[];
  readonly waters?: readonly Water[];
  readonly vessels?: readonly Vessel[];
}

/** What the user tapped to get to the form, by its uuid; else "New brew". */
export interface WayIn {
  /** "Repeat" at this brew. */
  readonly repeat?: string;
  /** "Edit" at this brew. */
  readonly edit?: string;
  /** "Brew" at this preparation. */
  readonly preparation?: string;
  /** "Brew" at this bean. */
  readonly bean?: string;
  /** A link, a code or a tag outside of the app. */
  readonly link?: string;
}

/**
 * Opens the form of a brew on stored data, as the app does, and saves it. A
 * test names what is stored, how the user came to the form and what is entered
 * there; which components take it in is known only to `brew-screen-drivers.ts`.
 */
export class BrewFormHarness {
  /** The form with the dialogs that belong to it; every other one is only answered. */
  private readonly dialogs = new RenderedDialogs({
    only: [BrewForm.ofNew, BrewForm.ofStored, ...BrewForm.dialogs],
    drawn: (view) => {
      if (view === this.form?.instance) {
        this.drawn = new BrewForm(this.form);
      }
    },
  });
  private readonly around = new BrewSurroundings({ screen: this.dialogs });
  /** The form that was drawn last, which may have closed since. */
  private drawn: BrewFormPage | undefined;
  private scale: RecordedScale | undefined;

  /** The fields of the form that is open. */
  public readonly fields: BrewFormFields = new BrewFields({
    form: () => this.page.element,
    chosen: (names) => this.closeChooser(names),
  });

  /**
   * Stores `data` and reads it, as the app does at its start. `instead` takes
   * the place of what is left out around the form.
   */
  public async store(
    data: StoredForBrewing,
    instead: readonly Provider[] = [],
  ): Promise<void> {
    // The graphs load their library in real time: a view could be closed before it is there.
    await loadUplot();
    await this.around.setUp(
      jsonCopy({
        SETTINGS: [data.settings],
        BEANS: [...data.beans],
        PREPARATION: [...data.preparations],
        MILL: [...data.mills],
        BREWS: [...(data.brews ?? [])],
        WATER: [...(data.waters ?? [])],
        VESSEL: [...(data.vessels ?? [])],
      }),
      [...BrewForm.providers(this.around), ...instead],
    );
    this.around.speakEnglish();
    TestBed.inject(UIHelper).setAppReady(2);
  }

  public async connect(scale: RecordedScale): Promise<void> {
    this.scale = scale;
    this.around.setScale(scale);
    await advance();
  }

  /**
   * The brew once the form has filled itself in; undefined when none opened.
   * The test goes on after `shownFor`, by default once the timers show their
   * times as well.
   */
  public async open(
    way: WayIn = {},
    shownFor = TIMES_SHOWN_MS,
  ): Promise<Readonly<IBrew> | undefined> {
    const before = this.form;
    void goIn(way);
    const filled = () => this.form !== before && this.page.filled();
    for (let frame = 0; frame < FRAMES_TO_OPEN && !filled(); frame++) {
      await advance();
      await this.around.untilLoaded();
    }
    if (this.form === before) {
      return undefined;
    }
    for (let report = 0; report < REPORTS_TO_OPEN && !filled(); report++) {
      await advance(REPORT_EVERY_MS);
    }
    if (!filled()) {
      throw new Error('The form did not fill itself in');
    }
    await advance(shownFor);
    return this.page.brew();
  }

  /** Taps a button of the form or of the bar below it, or of the live view while it is open. */
  public async tap(name: string): Promise<void> {
    tap(this.page.front(), name);
    await advance();
  }

  /** Takes a choice in the sheet a button of the form has opened. */
  public async chooseInSheet(choice: unknown): Promise<void> {
    const answer = { data: choice, role: CHOSEN_ROLE };
    this.around.closeDialog(this.around.opened.at(-1), answer);
    await advance();
  }

  /** The names of the values the live view shows beside the time. */
  public liveValues(): string[] {
    return this.page.liveValues();
  }

  /** Takes back what was recorded of a stored brew, to record it once more. */
  public async recordAnew(): Promise<void> {
    this.page.press('reset');
    await this.wait(RESET_MS);
  }

  /** Lets time pass; a connected scale goes on reporting what is on it. */
  public async wait(ms: number): Promise<void> {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      await advance(Math.min(REPORT_EVERY_MS, until - Date.now()));
      this.scale?.report();
    }
    await advance();
  }

  /** The user taps "Save"; the brew as it is stored then. */
  public async save(): Promise<IBrew> {
    const { db } = this.around;
    const { uuid } = this.page.brew().config;
    const before = db.uuids('BREWS');
    await this.tap('Save');
    await this.wait(SAVING_MS);
    return db
      .entries<IBrew>('BREWS')
      .find(({ config }) =>
        uuid ? config.uuid === uuid : !before.includes(config.uuid),
      );
  }

  /** The user leaves the form; a question about what was entered is answered with yes. */
  public async leave(): Promise<void> {
    if (!this.form) {
      return;
    }
    if (this.page.liveViewOpen()) {
      await this.tap('Back to the brew');
    }
    await this.tap(BrewForm.leaves);
    // The form that asks in a sheet of its own; the other one asks the app, which answers yes.
    if (this.around.closeDialog('', { data: 'discard', role: 'answered' })) {
      await advance();
    }
  }

  /**
   * Leaves the form and ends the test, which fails when something went wrong
   * without a word to the user, or still goes on a few seconds later.
   */
  public async close(): Promise<void> {
    try {
      await this.leave();
      await advance(AFTERWARDS_MS);
      expect([...this.around.errors, ...this.around.running()])
        .withContext('gone wrong unseen')
        .toEqual([]);
    } finally {
      this.dialogs.clear();
      this.around.tearDown();
    }
  }

  /** Ids of the dialogs the app opened. */
  public get opened(): readonly string[] {
    return this.around.opened;
  }

  /** What the app told the user, as keys of its texts. */
  public get messages(): readonly string[] {
    return this.around.messages;
  }

  /** What is in a file the app wrote; undefined without one. */
  public file(path: string): unknown {
    const text = this.around.disk.files.get(path);
    return text === undefined ? undefined : (JSON.parse(text) as unknown);
  }

  /** Undefined once it is closed. */
  private get form() {
    return this.dialogs.open(BrewForm.ofNew, BrewForm.ofStored);
  }

  /**
   * The form that is open. One that has closed still has its buttons, which do
   * nothing: a test that goes on in it by mistake would stay green.
   */
  private get page(): BrewFormPage {
    if (!this.form) {
      throw new Error('The form is not open');
    }
    return this.drawn;
  }

  /** Every chooser closes with the uuids of what was chosen, the one of the vessels with it alone. */
  private closeChooser(names: readonly string[]): void {
    const id = this.around.opened.at(-1);
    const uuids = names.map((name) => this.uuidOf(name));
    this.around.closeDialog(
      id,
      id === ''
        ? { data: uuids[0], role: CHOSEN_ROLE }
        : { data: { selected_values: uuids } },
    );
  }

  /** The uuid of the bean, preparation, accessory, grinder, water or vessel of this name. */
  private uuidOf(name: string): string {
    interface Named {
      readonly name: string;
      readonly config: { readonly uuid: string };
      readonly tools?: readonly Named[];
    }
    const entries = ['BEANS', 'PREPARATION', 'MILL', 'WATER', 'VESSEL'].flatMap(
      (key) => this.around.db.entries<Named>(key),
    );
    const tools = entries.flatMap((entry) => entry.tools ?? []);
    const found = [...entries, ...tools].find((entry) => entry.name === name);
    if (!found) {
      throw new Error(`Nothing is called "${name}"`);
    }
    return found.config.uuid;
  }
}

/** Resolves once the form is closed again. */
function goIn(way: WayIn): Promise<unknown> {
  const helper = TestBed.inject(UIBrewHelper);
  if (way.link !== undefined) {
    return TestBed.inject(IntentHandlerService).handleDeepLink(way.link);
  }
  if (way.edit !== undefined) {
    return helper.editBrew(entryOf<Brew>(UIBrewStorage, way.edit));
  }
  if (way.repeat !== undefined) {
    return helper.repeatBrew(entryOf<Brew>(UIBrewStorage, way.repeat));
  }
  if (way.preparation !== undefined) {
    return helper.addBrewWithPreparation(
      entryOf<Preparation>(UIPreparationStorage, way.preparation),
    );
  }
  if (way.bean !== undefined) {
    return helper.addBrewWithPresetBean(entryOf<Bean>(UIBeanStorage, way.bean));
  }
  return helper.addBrew();
}

/** The entry with this uuid as the lists of the app hand it to the form. */
function entryOf<T extends { config: { uuid: string } }>(
  token: Type<StorageClass>,
  uuid: string,
): T | undefined {
  return (TestBed.inject(token).getAllEntries() as T[]).find(
    (stored) => stored.config.uuid === uuid,
  );
}
