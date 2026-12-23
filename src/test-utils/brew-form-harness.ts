import {
  ApplicationRef,
  ComponentRef,
  createComponent,
  EnvironmentInjector,
  Provider,
  Type,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { BrewAddComponent } from '../app/brew/brew-add/brew-add.component';
import { BrewEditComponent } from '../app/brew/brew-edit/brew-edit.component';
import { BrewFlowComponent } from '../app/brew/brew-flow/brew-flow.component';
import {
  BrewSurroundings,
  DialogOptions,
  DrawnDialog,
} from '../brew-session/__tests__/brew-surroundings';
import { RecordedScale } from '../brew-session/__tests__/recorded-devices';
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
import { DatetimePopoverComponent } from '../popover/datetime-popover/datetime-popover.component';
import { IntentHandlerService } from '../services/intentHandler/intent-handler.service';
import { UIBeanStorage } from '../services/uiBeanStorage';
import { UIBrewHelper } from '../services/uiBrewHelper';
import { UIBrewStorage } from '../services/uiBrewStorage';
import { UIHelper } from '../services/uiHelper';
import { UIPreparationStorage } from '../services/uiPreparationStorage';
import { jsonCopy } from '../stores/core/read-only';
import { BrewFormFields } from './brew-form-fields';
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

type BrewForm = BrewAddComponent | BrewEditComponent;
const FORMS: readonly Type<BrewForm>[] = [BrewAddComponent, BrewEditComponent];
const FORM_IDS = [
  BrewAddComponent.COMPONENT_ID,
  BrewEditComponent.COMPONENT_ID,
];
const TIME_DIALOG = 'datetime-popover';

/**
 * Opens the form of a brew on stored data, as the app does, and saves it. A
 * test names what is stored, how the user came to the form and what is entered
 * there; which components take it in is known only here and in its fields.
 */
export class BrewFormHarness {
  private readonly around = new BrewSurroundings({
    screen: {
      show: (dialog) => this.show(dialog),
      hide: (id) => this.hide(id),
    },
  });
  private form: ComponentRef<BrewForm> | undefined;
  /** Lies over the form while it is open. */
  private liveView: ComponentRef<BrewFlowComponent> | undefined;
  private timeDialog: ComponentRef<DatetimePopoverComponent> | undefined;
  /** Called once the form has filled itself in. */
  private filled: jasmine.Spy | undefined;
  private scale: RecordedScale | undefined;

  /** The fields of the form that is open. */
  public readonly fields = new BrewFormFields({
    form: () => elementOf(this.form),
    dialog: () => elementOf(this.timeDialog),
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
      instead,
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
    this.filled = undefined;
    void goIn(way);
    const filled = () => this.filled?.calls.any() === true;
    for (let frame = 0; frame < FRAMES_TO_OPEN && !filled(); frame++) {
      await advance();
    }
    if (!this.form) {
      return undefined;
    }
    for (let report = 0; report < REPORTS_TO_OPEN && !filled(); report++) {
      await advance(REPORT_EVERY_MS);
    }
    if (!filled()) {
      throw new Error('The form did not fill itself in');
    }
    await advance(shownFor);
    return this.form.instance.data;
  }

  /** Taps a button of the form or of the bar below it, or of the live view while it is open. */
  public async tap(name: string): Promise<void> {
    tap(elementOf(this.liveView ?? this.form), name);
    await advance();
  }

  /** The names of the values the live view shows beside the time. */
  public liveValues(): string[] {
    if (!this.liveView) {
      throw new Error('The live view is not open');
    }
    const cells = elementOf(this.liveView).querySelectorAll('.cell:not(.time)');
    return [...cells].map((cell) => cell.firstElementChild.textContent.trim());
  }

  /** Takes back what was recorded of a stored brew, to record it once more. */
  public async recordAnew(): Promise<void> {
    await this.tap('Reset timer');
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
    const { uuid } = this.form.instance.data.config;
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
    if (this.liveView) {
      await this.tap('Back to the brew');
    }
    if (this.form) {
      await this.tap('Back');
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
      this.around.tearDown();
    }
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

  /** Renders a form, its live view and the dialog of a time; every other dialog is only answered. */
  private show({
    component,
    componentProps,
  }: DialogOptions): DrawnDialog | undefined {
    const form = FORMS.find((each) => each === component);
    let view: ComponentRef<unknown> | undefined;
    if (component === DatetimePopoverComponent) {
      view = this.timeDialog = rendered(
        DatetimePopoverComponent,
        componentProps,
      );
    } else if (component === BrewFlowComponent) {
      view = this.liveView = rendered(BrewFlowComponent, componentProps);
      // As Ionic does once the dialog is there.
      void this.liveView.instance.ionViewDidEnter();
    } else if (form) {
      view = this.form = rendered(form, componentProps);
      this.filled = spyOn(this.form.instance, 'brewLoaded').and.callThrough();
    }
    return view && { content: elementOf(view), entered: Promise.resolve() };
  }

  private hide(id: string): void {
    if (id === TIME_DIALOG) {
      destroyNextFrame(this.timeDialog);
    } else if (id === BrewFlowComponent.COMPONENT_ID && this.liveView) {
      destroyNextFrame(this.liveView);
      this.liveView = undefined;
    } else if (FORM_IDS.includes(id)) {
      destroyNextFrame(this.form);
      this.form = undefined;
    }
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

/**
 * What a dialog shows, as Ionic renders it, and not as a fixture: creating a
 * second one takes the first out of the page.
 */
function rendered<T>(
  component: Type<T>,
  inputs: Readonly<Record<string, unknown>> = {},
): ComponentRef<T> {
  const view = createComponent(component, {
    environmentInjector: TestBed.inject(EnvironmentInjector),
  });
  for (const [name, value] of Object.entries(inputs)) {
    view.setInput(name, value);
  }
  document.body.append(elementOf(view));
  TestBed.inject(ApplicationRef).attachView(view.hostView);
  // The fields of Ionic take over their names only once, when they load.
  view.changeDetectorRef.detectChanges();
  return view;
}

/** A dialog moves out of the page before it is gone. */
function destroyNextFrame(view: ComponentRef<unknown>): void {
  requestAnimationFrame(() => view.destroy());
}

function elementOf(view: ComponentRef<unknown>): HTMLElement {
  return view.location.nativeElement as HTMLElement;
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
