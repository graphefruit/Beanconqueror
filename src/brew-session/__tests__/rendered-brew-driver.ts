import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { BaristaPage } from '../../app/baristamode/barista/barista.page';
import { BrewAddComponent } from '../../app/brew/brew-add/brew-add.component';
import { BrewFlowComponent } from '../../app/brew/brew-flow/brew-flow.component';
import { MachineWrites } from '../../app/preparation/machine/machine-writes';
import { MachinePage } from '../../app/preparation/machine/machine.page';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { BrewBrewingGraphComponent } from '../../components/brews/brew-brewing-graph/brew-brewing-graph.component';
import { BrewBarAction, BrewBarButtons } from '../../interfaces/brew/brew-bar';
import { IBaristamodeBrew } from '../../interfaces/brew/iBaristamodeBrew';
import { IBrew } from '../../interfaces/brew/iBrew';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { BluetoothDeviceChooserPopoverComponent } from '../../popover/bluetooth-device-chooser-popover/bluetooth-device-chooser-popover.component';
import {
  stopEntries,
  StopValues,
} from '../../stores/preparations/machine-rules';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { StopProgram } from '../../stores/preparations/stop-weight-rules';
import { advance } from '../../test-utils/fake-clock';
import { typeInto } from '../../test-utils/type-into';
import type { BaristaScreen } from './barista-screen';
import type {
  BrewResult,
  BrewSessionDriver,
  BrewSetup,
  Recording,
  SavedBrew,
} from './brew-session-driver';
import {
  BARISTA_PAGE,
  BrewSurroundings,
  METHOD,
  PAGE_BEFORE,
  storedData,
} from './brew-surroundings';
import { findElement } from './find-element';
import { MachineStub } from './machine-stubs';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import { RenderedBaristaScreen } from './rendered-barista-screen';

/** Scales and sensors report about ten times a second. */
const REPORT_EVERY_MS = 100;
/** More frames than the app needs to build the form. */
const FRAMES_TO_BUILD = 60;
/** Taring, connecting and the first look at a machine take less. */
const OPENING_MS = 2000;
/** Taring, the start delay, resetting and saving take less. */
const LONGEST_WAIT_MS = 10_000;
/** Loading a part of the app takes less, and a test has five seconds in all. */
const LONGEST_LOAD_MS = 3000;
/** What the app does only once after a brew was left is over by then. */
const AFTERWARDS_MS = 6000;

/** Runs the brew form and the page of the barista mode as they are rendered. */
export class RenderedBrewDriver implements BrewSessionDriver {
  private around: BrewSurroundings | undefined;
  private page: BrewAddComponent | BaristaPage | undefined;
  private element: HTMLElement | undefined;
  /** That of the form; the page belongs to the router. */
  private fixture: ComponentFixture<BrewAddComponent> | undefined;
  /** Holds what is recorded, also when the view is gone. */
  private graph: BrewBrewingGraphComponent | undefined;
  private machine: MachineStub | undefined;
  private scale: RecordedScale | undefined;
  private pressure: RecordedPressure | undefined;
  private scaleConnected = false;
  private playedFrom = 0;

  public get barista(): BaristaScreen {
    return new RenderedBaristaScreen(this.element, this);
  }

  public async open(setup: BrewSetup): Promise<void> {
    this.around = new BrewSurroundings(setup.inBrowser);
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
    if (setup.mode === 'form') {
      this.showForm();
    } else {
      await this.goToPage();
    }
    let loaded = false;
    let watched = false;
    for (let frame = 0; frame < FRAMES_TO_BUILD; frame++) {
      await advance();
      if (!watched && this.page.brewBrewing) {
        watched = true;
        this.page.brewBrewing.loaded.subscribe(() => (loaded = true));
      }
    }
    await this.wait(OPENING_MS);
    if (!loaded) {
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

  public async press(action: BrewBarAction): Promise<void> {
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
    { readings = [], pressure = [] }: Recording,
    { from = 0, to = Infinity }: { from?: number; to?: number } = {},
  ): Promise<void> {
    const begin = Date.now() - from;
    this.playedFrom = begin;
    const reports = [
      ...readings.map(([ms, brew]) => ({
        ms,
        report: () => {
          this.scale?.put({ brew });
          this.reportWeight();
        },
      })),
      ...pressure.map(([ms, bar]) => ({
        ms,
        report: () => {
          this.pressure?.put(bar);
          this.pressure?.report();
        },
      })),
    ]
      .filter(({ ms }) => ms >= from && ms < to)
      .sort((a, b) => a.ms - b.ms);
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
    }
    await advance();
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

  public failStoring(what: 'shots' | 'graphs'): void {
    if (what === 'shots') {
      this.around.db.failingWrites.add('BARISTAMODE_BREWS');
    } else {
      this.around.filesFail = true;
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
      vibrations: around.phone.vibrations,
      screenStaysOn: around.phone.screenStaysOn,
      uploads: around.uploads,
      dialogs: around.opened,
      closed: around.closed.includes(BrewAddComponent.COMPONENT_ID),
    });
  }

  public async close(): Promise<readonly string[]> {
    try {
      this.answerQuestions('yes');
      await this.leave();
      await advance(AFTERWARDS_MS);
      return [...this.around.errors, ...this.running()];
    } finally {
      this.around.tearDown();
    }
  }

  private showForm(): void {
    this.fixture = TestBed.createComponent(BrewAddComponent);
    this.page = this.fixture.componentInstance;
    this.element = this.fixture.nativeElement as HTMLElement;
    // Ionic takes away what a closed dialog has shown.
    void this.around
      .openDialog(BrewAddComponent.COMPONENT_ID)
      .then(() => this.fixture.destroy());
  }

  private async goToPage(): Promise<void> {
    const harness = await RouterTestingHarness.create();
    this.page = await harness.navigateByUrl(BARISTA_PAGE, BaristaPage);
    this.element = harness.routeNativeElement;
  }

  private reportWeight(): void {
    if (this.scaleConnected) {
      this.scale.report();
    }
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

  private withFlow<T extends { flow_profile: string }>(brew: T): SavedBrew<T> {
    const file = this.around.files.get(brew.flow_profile);
    return {
      brew,
      flow: file === undefined ? undefined : (JSON.parse(file) as BrewFlow),
    };
  }
}
