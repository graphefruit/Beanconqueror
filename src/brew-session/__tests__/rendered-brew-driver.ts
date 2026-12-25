import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { TranslateService } from '@ngx-translate/core';

import { BaristaPage } from '../../app/baristamode/barista/barista.page';
import { BrewAddComponent } from '../../app/brew/brew-add/brew-add.component';
import { BrewEditComponent } from '../../app/brew/brew-edit/brew-edit.component';
import { BrewFlowComponent } from '../../app/brew/brew-flow/brew-flow.component';
import { MachineWrites } from '../../app/preparation/machine/machine-writes';
import { MachinePage } from '../../app/preparation/machine/machine.page';
import { PreparationModalSelectComponent } from '../../app/preparation/preparation-modal-select/preparation-modal-select.component';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { sleep } from '../../classes/devices';
import { BrewBrewingGraphComponent } from '../../components/brews/brew-brewing-graph/brew-brewing-graph.component';
import { REFERENCE_GRAPH_TYPE } from '../../enums/brews/referenceGraphType';
import { BrewBarAction, BrewBarButtons } from '../../interfaces/brew/brew-bar';
import { IBaristamodeBrew } from '../../interfaces/brew/iBaristamodeBrew';
import { IBrew } from '../../interfaces/brew/iBrew';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { ISettings } from '../../interfaces/settings/iSettings';
import { BluetoothDeviceChooserPopoverComponent } from '../../popover/bluetooth-device-chooser-popover/bluetooth-device-chooser-popover.component';
import { IntentHandlerService } from '../../services/intentHandler/intent-handler.service';
import { UIHelper } from '../../services/uiHelper';
import type { LiveReading } from '../../stores/brews/live-view-rules';
import {
  stopEntries,
  StopValues,
} from '../../stores/preparations/machine-rules';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { StopProgram } from '../../stores/preparations/stop-weight-rules';
import {
  advance,
  drainMicrotasks,
  suspendFor,
} from '../../test-utils/fake-clock';
import { STORED_BREW } from '../../test-utils/stored-entries';
import { buttonName, tap as tapByName } from '../../test-utils/tap';
import { typeText } from '../../test-utils/type-into';
import type { BrewReading, Measured } from '../brew-session';
import type { BaristaScreen } from './barista-screen';
import type {
  BrewField,
  BrewResult,
  BrewSessionDriver,
  BrewSetup,
  Recording,
  SavedBrew,
  TimeField,
  XeniaScript,
} from './brew-session-driver';
import {
  BARISTA_PAGE,
  BrewSurroundings,
  DialogScreen,
  METHOD,
  OTHER_METHOD,
  PAGE_BEFORE,
  STORED_GRAPH,
  storedData,
} from './brew-surroundings';
import { findElement } from './find-element';
import { MachineStub } from './machine-stubs';
import { NearbyDevices, PhoneBluetooth } from './phone-bluetooth';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import { RenderedBaristaScreen } from './rendered-barista-screen';

/** Scales and sensors report about ten times a second. */
const REPORT_EVERY_MS = 100;
/** More frames than the app needs to build the form. */
const FRAMES_TO_BUILD = 60;
/** Taring, connecting and the first look at a machine take less. */
const OPENING_MS = 2000;
/** A PRS reads its battery a second after it connected. */
const CONNECTING_MS = 1500;
/** Taring, the start delay, resetting and saving take less. */
const LONGEST_WAIT_MS = 10_000;
/** Loading a part of the app takes less, and a test has five seconds in all. */
const LONGEST_LOAD_MS = 3000;
/** What the app does only once after a brew was left is over by then. */
const AFTERWARDS_MS = 6000;

/** What a device tells, `ms` after the beginning of a recording. */
interface Report {
  readonly ms: number;
  readonly report: () => void;
}

type BrewForm = BrewAddComponent | BrewEditComponent;

const FORMS: Readonly<
  Record<'form' | 'edit', Type<BrewForm> & { COMPONENT_ID: string }>
> = {
  form: BrewAddComponent,
  edit: BrewEditComponent,
};

/** What each field is called: by its label, or by the id of the text that names it. */
const FIELD_NAMES: Readonly<Record<BrewField, string>> = {
  dose: 'BREW_DATA_GRIND_WEIGHT',
  grindSize: 'BREW_DATA_GRIND_SIZE',
  temperature: 'BREW_DATA_BREW_TEMPERATURE',
  note: 'note',
  time: 'BREW_DATA_TIME',
  bloomTime: 'BREW_DATA_COFFEE_BLOOMING_TIME',
  firstDrip: 'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
  waterQuantity: 'brew_quantity',
  beverageQuantity: 'brew_beverage_quantity',
  tds: 'BREW_DATA_TDS',
  stopWeightOfSanremo: 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_AT_WEIGHT',
  stopWeightOfXenia: 'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_AT_WEIGHT',
  stopWeightOfMove2: 'PREPARATION_DEVICE.TYPE_MOVE2.STOP_AT_WEIGHT',
};

const SCRIPT_NAMES: Readonly<Record<XeniaScript, string>> = {
  start: 'PREPARATION_DEVICE.TYPE_XENIA.PRESS_START_SCRIPT',
  atWeight: 'PREPARATION_DEVICE.TYPE_XENIA.CHOOSE_SCRIPT_AT_WEIGHT',
};

/** Runs the brew form and the page of the barista mode as they are rendered. */
export class RenderedBrewDriver implements BrewSessionDriver {
  private around: BrewSurroundings | undefined;
  private page: BrewForm | BaristaPage | undefined;
  private element: HTMLElement | undefined;
  /** That of the form; the page belongs to the router. */
  private fixture: ComponentFixture<BrewForm> | undefined;
  /** Holds what is recorded, also when the view is gone. */
  private graph: BrewBrewingGraphComponent | undefined;
  private live: LiveReading = {};
  private readonly told: BrewReading[] = [];
  private machine: MachineStub | undefined;
  private scale: RecordedScale | undefined;
  private pressure: RecordedPressure | undefined;
  private radio: PhoneBluetooth | undefined;
  private devices: NearbyDevices = {};
  private scaleConnected = false;
  private playedFrom = 0;

  /** Without a `screen` no dialog is shown and no graph painted. */
  public constructor(private readonly screen?: DialogScreen) {}

  public get barista(): BaristaScreen {
    return new RenderedBaristaScreen(this.element, this);
  }

  public async open(setup: BrewSetup): Promise<void> {
    await this.surround(setup);
    await this.connectDevices(setup);
    if (setup.mode === 'barista') {
      await this.goToPage();
    } else {
      this.showForm(setup.mode, setup);
    }
    const ready = await this.untilReady();
    if (!ready && !setup.unanswered) {
      throw new Error('The brew was not ready in time');
    }
    this.graph = this.page.brewBrewing.brewBrewingGraphEl;
    this.graph.readings$.subscribe(
      (reading) => (this.live = { ...this.live, ...reading }),
    );
    this.graph.readings.changes$.subscribe((reading) =>
      this.told.push(reading),
    );
    if (setup.dose !== undefined) {
      await this.enter('dose', String(setup.dose));
    }
    this.playedFrom = Date.now();
  }

  public buttons(): BrewBarButtons {
    const bar = this.bar();
    const action = (button: Element) => button.getAttribute('data-action');
    return {
      phase: bar.getAttribute('data-phase') as BrewBarButtons['phase'],
      side: [...bar.querySelectorAll('.side')].map(
        action,
      ) as unknown as BrewBarButtons['side'],
      main: action(bar.querySelector('.main')) as BrewBarButtons['main'],
    };
  }

  public mainName(): string {
    return buttonName(this.bar().querySelector<HTMLButtonElement>('.main'));
  }

  public async tap(action: BrewBarAction): Promise<void> {
    const button = this.button(action);
    if (!button) {
      throw new Error(
        `The bar offers no "${action}": ${JSON.stringify(this.buttons())}`,
      );
    }
    // As the browser and a screen reader do with a button that is tapped.
    button.focus();
    button.click();
    await advance();
  }

  public async press(action: BrewBarAction): Promise<void> {
    await this.tap(action);
    await this.untilFree(`"${action}"`);
    if (action === 'save') {
      await this.wait(1000);
    }
    if (action === 'reset') {
      // The time of the brew is written into its field half a second later.
      await this.wait(500);
    }
  }

  public focused(): BrewBarAction | undefined {
    const { activeElement } = document;
    return this.bar().contains(activeElement)
      ? (activeElement.getAttribute('data-action') as BrewBarAction)
      : undefined;
  }

  public async enter(field: BrewField, text: string): Promise<void> {
    typeText(await this.field(field), text);
    await advance();
  }

  public async enterTime(field: TimeField, seconds: number): Promise<void> {
    (await this.field(field)).click();
    await advance();
    const displayingTime = new Date(2026, 0, 15, 0, 0, seconds).toISOString();
    this.around.closeDialog('datetime-popover', { data: { displayingTime } });
    await advance();
  }

  public async shown(field: BrewField): Promise<string> {
    return (await this.field(field)).value;
  }

  public async chooseScript(script: XeniaScript, id: number): Promise<void> {
    const select = this.select(SCRIPT_NAMES[script]);
    select.value = id;
    select.dispatchEvent(
      new CustomEvent('ionChange', { detail: { value: id } }),
    );
    await this.wait(200);
  }

  public shownScript(script: XeniaScript): string {
    const { shadowRoot } = this.select(SCRIPT_NAMES[script]);
    return shadowRoot.querySelector('.select-text').textContent;
  }

  public shows(key: string): boolean {
    return this.element.textContent.includes(this.text(key));
  }

  public async play(
    recording: Recording,
    { from = 0, to = Infinity }: { from?: number; to?: number } = {},
  ): Promise<void> {
    const begin = Date.now() - from;
    this.playedFrom = begin;
    const played = this.reportsOf(recording).filter(
      ({ ms }) => ms >= from && ms < to,
    );
    const last = Math.max(from, ...played.map(({ ms }) => ms));
    const reports = [
      ...played,
      ...this.reportsBeside(recording, from, to === Infinity ? last : to),
    ].sort((a, b) => a.ms - b.ms);
    for (const { ms, report } of reports) {
      await advance(Math.max(0, begin + ms - Date.now()));
      report();
    }
    await advance(to === Infinity ? 0 : begin + to - Date.now());
  }

  public async wait(ms: number): Promise<void> {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      await advance(Math.min(REPORT_EVERY_MS, until - Date.now()));
      this.reportWeight();
      this.pressure?.report();
      this.devices.pressure?.report();
      this.devices.thermometer?.report();
    }
    await advance();
  }

  public async sleep(ms: number): Promise<void> {
    suspendFor(ms);
    await advance();
  }

  public shareMachine(): () => void {
    return this.around.shareMachine();
  }

  public async waitForMessage(message: string): Promise<void> {
    await this.untilLoaded(
      () => this.around.messages.includes(message),
      `message "${message}"`,
    );
  }

  public async connectScale(scale: RecordedScale): Promise<void> {
    this.scale = scale;
    this.scaleConnected = true;
    this.around.setScale(scale);
    this.around.closeDialog(BluetoothDeviceChooserPopoverComponent.POPOVER_ID);
    await advance();
  }

  public async disconnectScale(): Promise<void> {
    this.scaleConnected = false;
    this.around.setScale(null);
    await advance();
  }

  public async answerSaveCountdown(role: 'cancel' | 'save'): Promise<void> {
    this.around.answerSaveCountdown(role);
    await this.wait(1000);
  }

  public answerQuestions(answer: 'yes' | 'no'): void {
    this.around.answer = answer === 'yes' ? 'YES' : 'NO';
  }

  public async openMachinePage(): Promise<void> {
    this.find(
      '[role=button][aria-label^=PREPARATION_DEVICE_CONNECTION]',
      'button of the machine',
    ).click();
    await this.untilLoaded(
      () => this.around.opened.at(-1) === MachinePage.COMPONENT_ID,
      'page of the machine',
    );
  }

  public async closeMachinePage(): Promise<void> {
    this.around.closeDialog(MachinePage.COMPONENT_ID);
    await advance();
  }

  public async setProgram(
    program: StopProgram,
    values: Partial<StopValues>,
  ): Promise<void> {
    const [method] = TestBed.inject(PreparationStore).entries();
    const stop = stopEntries(
      method.connectedPreparationDevice,
      [],
      METHOD,
    ).find((entry) => entry.mode === 'barista' && entry.program === program);
    await TestBed.inject(MachineWrites).stop(method, stop, {
      weight: stop.weight,
      lag: stop.lag.seconds,
      ...values,
    });
    await advance();
  }

  public async changeMethod(): Promise<void> {
    const other =
      this.page.data.method_of_preparation === METHOD ? OTHER_METHOD : METHOD;
    // It opens the list of methods instead of the native choice.
    this.select('BREW_DATA_PREPARATION_METHOD').click();
    await advance();
    this.around.closeDialog(PreparationModalSelectComponent.COMPONENT_ID, {
      data: { selected_values: [other] },
    });
    // The devices follow a moment later.
    await this.wait(1000);
  }

  public async connectMachineAgain(): Promise<void> {
    const name = this.text('PREPARATION_MACHINE_RECONNECT');
    const row = [...this.element.querySelectorAll('ion-item')].find(
      ({ textContent }) => textContent.includes(name),
    );
    if (!row) {
      throw new Error('The form does not offer to connect the machine again');
    }
    row.click();
    await advance();
  }

  public async magicTap(): Promise<void> {
    window.dispatchEvent(new Event('voiceOverMagicTap'));
    await advance();
    await this.untilFree('the double tap with two fingers');
  }

  public async pressBack(): Promise<void> {
    await this.around.pressBack();
    await advance();
  }

  public async openLink(link: string): Promise<void> {
    TestBed.inject(UIHelper).setAppReady(1);
    TestBed.inject(IntentHandlerService).openLink(link);
    await advance();
  }

  /** Without a `screen` there is no view that would close itself with a stop. */
  public liveViewOpen(): boolean {
    return this.around.isOpen(BrewFlowComponent.COMPONENT_ID);
  }

  public async closeLiveView(): Promise<void> {
    const closed = this.around.closeDialog(BrewFlowComponent.COMPONENT_ID);
    if (!closed && this.buttons().phase !== 'done') {
      throw new Error('The live view is not open');
    }
    await advance();
  }

  public async askRefractometer(): Promise<void> {
    // Ionic moves the name of a button into it; its symbol stays.
    this.find(
      'ion-button:has(ion-icon[name=beanconqueror-microscope])',
      'button that asks the refractometer',
    ).click();
    await advance();
  }

  public async tapPressure(): Promise<void> {
    const name = this.text('A11Y.ZERO_PRESSURE');
    const button = [
      ...this.element.querySelectorAll<HTMLElement>('[role=button]'),
    ].find(({ textContent }) => textContent.includes(name));
    if (!button) {
      throw new Error('The form offers nowhere to set the pressure to zero');
    }
    button.click();
    await advance();
  }

  public async undoImport(): Promise<void> {
    tapByName(this.element, this.text('SHOT_IMPORT.UNDO_SPOKEN'));
    await advance();
  }

  public async weighOneOfTwoCups(): Promise<void> {
    this.find(
      'brew-brewing-graph ion-checkbox',
      'box for one of two cups',
    ).click();
    await advance();
  }

  public async showApp(shown: boolean): Promise<void> {
    await this.radio.showApp(shown);
    await advance();
  }

  public failStoring(what: 'shots' | 'graphs'): void {
    if (what === 'shots') {
      this.around.db.failingWrites.add('BARISTAMODE_BREWS');
    } else {
      this.around.disk.refuses = () => true;
    }
  }

  public storeSlowly(ms: number): void {
    this.around.db.writesTake = ms;
  }

  public async leave(): Promise<void> {
    if (this.page instanceof BaristaPage) {
      // Not awaited, as it waits for the answer to what the app asks.
      void TestBed.inject(Router).navigateByUrl(PAGE_BEFORE);
    } else if (!this.fixture.componentRef.hostView.destroyed) {
      // The live view lies over the form and goes first.
      this.around.closeDialog(BrewFlowComponent.COMPONENT_ID);
      this.find(
        'app-header-dismiss-button ion-button',
        'button to go back',
      ).click();
    }
    await advance();
  }

  public running(): readonly string[] {
    return this.around.running();
  }

  public isCovered(): boolean {
    return this.around.busy;
  }

  public reading(): BrewReading {
    return this.graph.readings.latest();
  }

  public readings(): readonly BrewReading[] {
    return [...this.told];
  }

  public measured(): Measured {
    return this.graph.measured();
  }

  public writtenPastForm(): readonly string[] {
    const written: string[] = [];
    // The graph runs the brew. From now on it has one of its own hand, which is the same but for this.
    this.graph.data = new Proxy(this.graph.data, {
      set: (brew, field, value) => {
        written.push(String(field));
        return Reflect.set(brew, field, value);
      },
    });
    return written;
  }

  public result(): BrewResult {
    const { around, page } = this;
    // A copy: what comes later belongs to the next result.
    return structuredClone<BrewResult>({
      brew: page.data,
      flow: this.graph.flow_profile_raw,
      machineNotes: this.graph.machineNotes,
      stoppedBy: this.graph.stoppedBy(),
      live: this.live,
      brews: around.db
        .entries<IBrew>('BREWS')
        .filter((brew) => brew.config.uuid !== 'before')
        .map((brew) => this.withFlow(brew)),
      shots: around.db
        .entries<IBaristamodeBrew>('BARISTAMODE_BREWS')
        .map((shot) => this.withFlow(shot)),
      machine: around.db.entry<IPreparation>('PREPARATION', METHOD)
        .connectedPreparationDevice.customParams as Record<string, unknown>,
      settings: around.db.entry<ISettings>('SETTINGS'),
      toScale: this.scale?.commands ?? [],
      scalesLookedFor: around.scalesLookedFor,
      toSensor: this.pressure?.commands ?? [],
      toMachine: (this.machine?.received ?? []).map(
        ({ at, command }) => [at - this.playedFrom, command] as const,
      ),
      messages: around.messages,
      waits: around.waits,
      said: around.said,
      spoken: around.phone.spoken,
      saying: around.phone.saying,
      vibrations: around.phone.vibrations,
      screenStaysOn: around.phone.screenStaysOn,
      uploads: around.uploads,
      dialogs: around.opened,
      closed: [
        BrewAddComponent.COMPONENT_ID,
        BrewEditComponent.COMPONENT_ID,
      ].some((id) => around.closed.includes(id)),
    });
  }

  public async close(): Promise<readonly string[]> {
    try {
      this.answerQuestions('yes');
      await this.leave();
      await advance(AFTERWARDS_MS);
      return [...this.around.errors, ...this.running()];
    } finally {
      this.machine?.uninstall?.();
      this.around.tearDown();
    }
  }

  private async surround(setup: BrewSetup): Promise<void> {
    this.devices = setup.devices ?? {};
    this.radio = setup.devices && new PhoneBluetooth(setup.devices);
    this.around = new BrewSurroundings({
      inBrowser: setup.inBrowser,
      voiceOver: setup.voiceOver,
      screen: this.screen,
      radio: this.radio,
    });
    this.around.phone.speaksFor = setup.speaksFor ?? 0;
    await this.around.setUp(storedData(setup));
    if (setup.storedGraph) {
      this.around.disk.files.set(
        STORED_GRAPH,
        JSON.stringify(setup.storedGraph),
      );
    }
    if (setup.voiceOver) {
      this.around.speakEnglish();
    }
    this.machine = setup.machine ?? setup.otherMethod?.machine;
    this.machine?.install();
  }

  private async connectDevices({ scale, pressure }: BrewSetup): Promise<void> {
    this.pressure = pressure;
    if (pressure) {
      this.around.setPressure(pressure);
    }
    if (scale) {
      await this.connectScale(scale);
    }
    if (this.radio) {
      this.radio.connect();
      await this.wait(CONNECTING_MS);
      this.radio.forgetCommands();
    }
  }

  /** Lets the page build itself and connect its machine; resolves whether the brew was ready by then. */
  private async untilReady(): Promise<boolean> {
    let loaded = false;
    // Round by round: a form with nothing to wait for loads within one advance().
    for (
      let round = 0;
      !this.page.brewBrewing && round < FRAMES_TO_BUILD;
      round++
    ) {
      jasmine.clock().tick(0);
      await drainMicrotasks();
    }
    this.page.brewBrewing?.loaded.subscribe(() => (loaded = true));
    for (let frame = 0; frame < FRAMES_TO_BUILD; frame++) {
      await advance();
    }
    await this.wait(OPENING_MS);
    return loaded;
  }

  private showForm(
    mode: 'form' | 'edit',
    { compareWith, closingTakes = 0 }: BrewSetup,
  ): void {
    const { COMPONENT_ID } = FORMS[mode];
    // The app looks for the form by its tag.
    this.fixture = TestBed.createComponent<BrewForm>(FORMS[mode], {
      inferTagName: true,
    });
    const form = this.fixture.componentInstance;
    this.page = form;
    this.element = this.fixture.nativeElement as HTMLElement;
    if (form instanceof BrewEditComponent) {
      form.brew = this.around.db.entry<IBrew>('BREWS', STORED_BREW);
    } else {
      form.brew_flow_preset = compareWith;
    }
    // Ionic tells the content of a dialog, and takes it away once that is closed.
    void this.around.openDialog(COMPONENT_ID, this.element).then(async () => {
      form.ionViewWillLeave();
      if (closingTakes > 0) {
        await sleep(closingTakes);
      }
      this.fixture.destroy();
    });
    form.ionViewDidEnter();
  }

  private async goToPage(): Promise<void> {
    const harness = await RouterTestingHarness.create();
    this.page = await harness.navigateByUrl(BARISTA_PAGE, BaristaPage);
    this.element = harness.routeNativeElement;
  }

  private reportsOf({ readings = [], pressure = [] }: Recording): Report[] {
    const scale = this.scale ?? this.devices.scale;
    const sensor = this.pressure ?? this.devices.pressure;
    return [
      ...readings.map(([ms, brew]) => ({
        ms,
        report: () => {
          scale?.put({ brew });
          this.reportWeight();
        },
      })),
      ...pressure.map(([ms, bar]) => ({
        ms,
        report: () => {
          sensor?.put(bar);
          sensor?.report();
        },
      })),
    ];
  }

  /** What the devices tell meanwhile, as in wait(), of which the recording has no readings. */
  private reportsBeside(
    { readings, pressure }: Recording,
    from: number,
    to: number,
  ): Report[] {
    const { scale, pressure: sensor, thermometer } = this.devices;
    const beside = [
      readings ? undefined : scale,
      pressure ? undefined : sensor,
      thermometer,
    ].filter((device) => device !== undefined);
    return beside.flatMap((device) =>
      Array.from({ length: (to - from) / REPORT_EVERY_MS }, (_, i) => ({
        ms: from + (i + 1) * REPORT_EVERY_MS,
        report: () => device.report(),
      })),
    );
  }

  /** The message to wait covers the app, so there is no next tap before it goes. */
  private async untilFree(after: string): Promise<void> {
    for (let waited = 0; this.around.busy; waited += REPORT_EVERY_MS) {
      if (waited >= LONGEST_WAIT_MS) {
        throw new Error(
          `The app still shows "${this.around.waits.at(-1)}" after ${after}`,
        );
      }
      await this.wait(REPORT_EVERY_MS);
    }
  }

  private async field(
    field: BrewField,
  ): Promise<HTMLInputElement | HTMLTextAreaElement> {
    const name = FIELD_NAMES[field];
    const label = this.text(name);
    for (const input of this.element.querySelectorAll<
      HTMLIonInputElement | HTMLIonTextareaElement
    >('ion-input, ion-textarea')) {
      const native = await input.getInputElement();
      if (
        input.label === label ||
        native.getAttribute('aria-labelledby') === name
      ) {
        return native;
      }
    }
    throw new Error(`The form has no field "${label}"`);
  }

  /** The field of the form that offers a choice, by the key of its label. */
  private select(key: string): HTMLIonSelectElement {
    const name = this.text(key);
    const found = [...this.element.querySelectorAll('ion-select')].find(
      ({ label }) => label === name,
    );
    if (!found) {
      throw new Error(`The form offers no choice of "${name}"`);
    }
    return found;
  }

  private text(key: string): string {
    return TestBed.inject(TranslateService).instant(key) as string;
  }

  private reportWeight(): void {
    if (this.scaleConnected) {
      this.scale.report();
    }
    this.devices.scale?.report();
  }

  /** "Save" stands at the top before a brew and in the bar after it, the others always in the bar. */
  private button(action: BrewBarAction): HTMLElement | null {
    const inBar = `app-brew-bar [data-action="${action}"]`;
    return this.element.querySelector<HTMLElement>(
      action === 'save' ? `${inBar}, .head-save` : inBar,
    );
  }

  private bar(): Element {
    return this.find(
      'app-brew-bar [role=region]',
      'bar with the buttons of the brew',
    );
  }

  /** The clock does not hold back what the app loads only when it needs it. */
  private async untilLoaded(there: () => boolean, what: string): Promise<void> {
    const asked = performance.now();
    while (!there()) {
      if (performance.now() - asked > LONGEST_LOAD_MS) {
        throw new Error(`There came no ${what}`);
      }
      await advance();
    }
  }

  private find(selector: string, what: string): HTMLElement {
    return findElement(this.element, selector, what);
  }

  private withFlow<
    T extends Pick<IBrew, 'flow_profile'> &
      Partial<Pick<IBrew, 'reference_flow_profile'>>,
  >(brew: T): SavedBrew<T> {
    const { flow_profile, reference_flow_profile: reference } = brew;
    return {
      brew,
      flow: this.graphIn(flow_profile),
      comparedWith:
        reference?.type === REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH
          ? this.graphIn(`importedGraph/${reference.uuid}_flow_profile.json`)
          : undefined,
    };
  }

  private graphIn(path: string): BrewFlow | undefined {
    const file = this.around.disk.files.get(path);
    return file === undefined ? undefined : (JSON.parse(file) as BrewFlow);
  }
}
