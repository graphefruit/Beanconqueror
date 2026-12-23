import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { BaristaPage } from '../../app/baristamode/barista/barista.page';
import { BrewAddComponent } from '../../app/brew/brew-add/brew-add.component';
import { BrewEditComponent } from '../../app/brew/brew-edit/brew-edit.component';
import { BrewFlowComponent } from '../../app/brew/brew-flow/brew-flow.component';
import { MachineWrites } from '../../app/preparation/machine/machine-writes';
import { MachinePage } from '../../app/preparation/machine/machine.page';
import { PreparationModalSelectComponent } from '../../app/preparation/preparation-modal-select/preparation-modal-select.component';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { BrewBrewingGraphComponent } from '../../components/brews/brew-brewing-graph/brew-brewing-graph.component';
import { BrewBarAction, BrewBarButtons } from '../../interfaces/brew/brew-bar';
import { IBaristamodeBrew } from '../../interfaces/brew/iBaristamodeBrew';
import { IBrew } from '../../interfaces/brew/iBrew';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { ISettings } from '../../interfaces/settings/iSettings';
import {
  stopEntries,
  StopValues,
} from '../../stores/preparations/machine-rules';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { StopProgram } from '../../stores/preparations/stop-weight-rules';
import { advance, drainMicrotasks } from '../../test-utils/fake-clock';
import { typeInto } from '../../test-utils/type-into';
import type {
  BrewResult,
  BrewSessionDriver,
  BrewSetup,
  Recording,
  SavedBrew,
} from './brew-session-driver';
import {
  BrewSurroundings,
  DialogScreen,
  METHOD,
  OTHER_METHOD,
  STORED_BREW,
  storedData,
} from './brew-surroundings';
import { MachineStub } from './machine-stubs';
import { NearbyDevices, PhoneBluetooth } from './phone-bluetooth';
import { RecordedPressure, RecordedScale } from './recorded-devices';

/** Scales and sensors report about ten times a second. */
const REPORT_EVERY_MS = 100;
/** More frames than the app needs to build the form. */
const FRAMES_TO_BUILD = 60;
/** Taring, connecting and the first look at a machine take less. */
const OPENING_MS = 2000;
/** Sensors set themselves to zero a second after they connected. */
const CONNECTING_MS = 1500;
/** Taring, the start delay, resetting and saving take less. */
const LONGEST_WAIT_MS = 10_000;
/** What the app does only once after a brew was left is over by then. */
const AFTERWARDS_MS = 6000;

/** What a device tells, `ms` after the beginning of a recording. */
interface Report {
  readonly ms: number;
  readonly report: () => void;
}

type BrewPage = BrewAddComponent | BrewEditComponent | BaristaPage;

const PAGES: Readonly<
  Record<BrewSetup['mode'], Type<BrewPage> & { COMPONENT_ID?: string }>
> = {
  form: BrewAddComponent,
  edit: BrewEditComponent,
  barista: BaristaPage,
};

/** Runs the brew form and the page of the barista mode as they are rendered. */
export class RenderedBrewDriver implements BrewSessionDriver {
  private around: BrewSurroundings | undefined;
  private fixture: ComponentFixture<BrewPage> | undefined;
  /** Holds what is recorded, also when the view is gone. */
  private graph: BrewBrewingGraphComponent | undefined;
  private machine: MachineStub | undefined;
  private scale: RecordedScale | undefined;
  private pressure: RecordedPressure | undefined;
  private phone: PhoneBluetooth | undefined;
  private devices: NearbyDevices = {};
  private scaleConnected = false;
  private playedFrom = 0;

  /** Without a `screen` no dialog is shown and no graph painted. */
  public constructor(private readonly screen?: DialogScreen) {}

  public async open(setup: BrewSetup): Promise<void> {
    this.devices = setup.devices ?? {};
    this.phone = setup.devices && new PhoneBluetooth(setup.devices);
    this.around = new BrewSurroundings({
      inBrowser: setup.inBrowser,
      screen: this.screen,
      radio: this.phone,
    });
    await this.around.setUp(storedData(setup));
    this.machine = setup.machine;
    this.machine?.install();
    this.pressure = setup.pressure;
    if (this.pressure) {
      this.around.setPressure(this.pressure);
    }
    if (setup.scale) {
      await this.connectScale(setup.scale);
    }
    if (this.phone) {
      this.phone.connect();
      await this.wait(CONNECTING_MS);
      this.phone.forgetCommands();
    }
    this.show(setup.mode);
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
    if (!loaded && !setup.unanswered) {
      throw new Error('The brew was not ready in time');
    }
    this.graph = this.page.brewBrewing.brewBrewingGraphEl;
    if (setup.dose !== undefined) {
      await typeInto(
        this.element,
        'BREW_DATA_GRIND_WEIGHT',
        String(setup.dose),
      );
      await advance();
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

  public async tap(action: BrewBarAction): Promise<void> {
    const button = this.bar().querySelector<HTMLButtonElement>(
      `[data-action="${action}"]`,
    );
    if (!button) {
      throw new Error(
        `The bar offers no "${action}": ${JSON.stringify(this.buttons())}`,
      );
    }
    button.click();
    await advance();
  }

  public async press(action: BrewBarAction): Promise<void> {
    await this.tap(action);
    // The message to wait covers the app, so there is no next tap before it goes.
    for (let waited = 0; this.around.busy; waited += REPORT_EVERY_MS) {
      if (waited >= LONGEST_WAIT_MS) {
        throw new Error(
          `The app still shows "${this.around.waits.at(-1)}" after "${action}"`,
        );
      }
      await this.wait(REPORT_EVERY_MS);
    }
    if (action === 'save') {
      await this.wait(1000);
    }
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

  public async enterFirstDrip(seconds: number): Promise<void> {
    this.find(
      '[label-id=brewFirstDripTime] ion-input',
      'field for the time of the first drip',
    ).click();
    await advance();
    const displayingTime = new Date(2026, 0, 15, 0, 0, seconds).toISOString();
    this.around.closeDialog('datetime-popover', { data: { displayingTime } });
    await advance();
  }

  public shareMachine(): () => void {
    return this.around.shareMachine();
  }

  public async connectScale(scale: RecordedScale): Promise<void> {
    this.scale = scale;
    this.scaleConnected = true;
    this.around.setScale(scale);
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

  public async openMachinePage(): Promise<void> {
    this.find(
      '[role=button][aria-label^=PREPARATION_DEVICE_CONNECTION]',
      'button of the machine',
    ).click();
    const { opened } = this.around;
    // The app loads the page when it opens it, which the clock does not hold back.
    const asked = performance.now();
    while (opened.at(-1) !== MachinePage.COMPONENT_ID) {
      if (performance.now() - asked > LONGEST_WAIT_MS) {
        throw new Error('The page of the machine does not open');
      }
      await advance();
    }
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

  public refuseNextQuestion(): void {
    this.around.nextAnswer = 'NO';
  }

  public async changeMethod(): Promise<void> {
    const other =
      this.page.data.method_of_preparation === METHOD ? OTHER_METHOD : METHOD;
    // It opens the list of methods instead of the native choice.
    [...this.element.querySelectorAll('ion-select')]
      .find(({ label }) => label === 'BREW_DATA_PREPARATION_METHOD')
      .click();
    await advance();
    this.around.closeDialog(PreparationModalSelectComponent.COMPONENT_ID, {
      data: { selected_values: [other] },
    });
    // The devices follow a moment later.
    await this.wait(1000);
  }

  public async closeLiveView(): Promise<void> {
    if (!this.around.closeDialog(BrewFlowComponent.COMPONENT_ID)) {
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

  public async showApp(shown: boolean): Promise<void> {
    await this.phone.showApp(shown);
    await advance();
  }

  public async leave(): Promise<void> {
    if (this.fixture.componentRef.hostView.destroyed) {
      return;
    }
    if (!(this.page instanceof BaristaPage)) {
      // The live view lies over the form and goes first.
      this.around.closeDialog(BrewFlowComponent.COMPONENT_ID);
      this.find(
        'app-header-dismiss-button ion-button',
        'button to go back',
      ).click();
    } else {
      // As the router does with a page it goes back from.
      this.fixture.destroy();
    }
    await advance();
  }

  public running(): readonly string[] {
    return this.around.running();
  }

  public result(): BrewResult {
    const { around, page } = this;
    // A copy: what comes later belongs to the next result.
    return structuredClone<BrewResult>({
      brew: page.data,
      flow: this.graph.flow_profile_raw,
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
      toSensor: this.pressure?.commands ?? [],
      toMachine: (this.machine?.received ?? []).map(
        ({ at, command }) => [at - this.playedFrom, command] as const,
      ),
      messages: around.messages,
      waits: around.waits,
      said: around.said,
      vibrations: around.vibrations,
      dialogs: around.opened,
      closed: [
        BrewAddComponent.COMPONENT_ID,
        BrewEditComponent.COMPONENT_ID,
      ].some((id) => around.closed.includes(id)),
    });
  }

  public async close(): Promise<readonly string[]> {
    try {
      await this.leave();
      await advance(AFTERWARDS_MS);
      return [...this.around.errors, ...this.running()];
    } finally {
      this.machine?.uninstall?.();
      this.around.tearDown();
    }
  }

  private show(mode: BrewSetup['mode']): void {
    const page = PAGES[mode];
    if (page.COMPONENT_ID) {
      // Ionic takes away what a closed dialog has shown.
      void this.around
        .openDialog(page.COMPONENT_ID)
        .then(() => this.fixture.destroy());
    }
    this.fixture = TestBed.createComponent<BrewPage>(page);
    if (this.page instanceof BrewEditComponent) {
      this.page.brew = this.around.db.entry<IBrew>('BREWS', STORED_BREW);
    }
  }

  private get page(): BrewPage {
    return this.fixture.componentInstance;
  }

  private get element(): HTMLElement {
    return this.fixture.nativeElement as HTMLElement;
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

  private reportWeight(): void {
    if (this.scaleConnected) {
      this.scale.report();
    }
    this.devices.scale?.report();
  }

  private bar(): Element {
    return this.find(
      'app-brew-bar [role=region]',
      'bar with the buttons of the brew',
    );
  }

  private find(selector: string, what: string): HTMLElement {
    const found = this.element.querySelector<HTMLElement>(selector);
    if (!found) {
      throw new Error(`There is no ${what}`);
    }
    return found;
  }

  private withFlow<T extends { flow_profile: string }>(brew: T): SavedBrew<T> {
    const file = this.around.files.get(brew.flow_profile);
    return {
      brew,
      flow: file === undefined ? undefined : (JSON.parse(file) as BrewFlow),
    };
  }
}
