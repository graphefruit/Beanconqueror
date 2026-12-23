import { ComponentFixture, TestBed } from '@angular/core/testing';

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
  storedData,
} from './brew-surroundings';
import { MachineStub } from './machine-stubs';
import { RecordedPressure, RecordedScale } from './recorded-devices';

/** Scales and sensors report about ten times a second. */
const REPORT_EVERY_MS = 100;
/** More frames than the app needs to build the form. */
const FRAMES_TO_BUILD = 60;
/** Taring, connecting and the first look at a machine take less. */
const OPENING_MS = 2000;
/** Taring, the start delay, resetting and saving take less. */
const LONGEST_WAIT_MS = 10_000;
/** What the app does only once after a brew was left is over by then. */
const AFTERWARDS_MS = 6000;

/** Runs the brew form and the page of the barista mode as they are rendered. */
export class RenderedBrewDriver implements BrewSessionDriver {
  private around: BrewSurroundings | undefined;
  private fixture: ComponentFixture<BrewAddComponent | BaristaPage> | undefined;
  /** Holds what is recorded, also when the view is gone. */
  private graph: BrewBrewingGraphComponent | undefined;
  private machine: MachineStub | undefined;
  private scale: RecordedScale | undefined;
  private pressure: RecordedPressure | undefined;
  private scaleConnected = false;
  private playedFrom = 0;

  /** Without a `screen` no dialog is shown and no graph painted. */
  public constructor(private readonly screen?: DialogScreen) {}

  public async open(setup: BrewSetup): Promise<void> {
    this.around = new BrewSurroundings(setup.inBrowser, this.screen);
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
      // Ionic takes away what a closed dialog has shown.
      void this.around
        .openDialog(BrewAddComponent.COMPONENT_ID)
        .then(() => this.fixture.destroy());
    }
    this.fixture = TestBed.createComponent<BrewAddComponent | BaristaPage>(
      setup.mode === 'form' ? BrewAddComponent : BaristaPage,
    );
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

  public async leave(): Promise<void> {
    if (this.fixture.componentRef.hostView.destroyed) {
      return;
    }
    if (this.page instanceof BrewAddComponent) {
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
      dialogs: around.opened,
      closed: around.closed.includes(BrewAddComponent.COMPONENT_ID),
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

  private get page(): BrewAddComponent | BaristaPage {
    return this.fixture.componentInstance;
  }

  private get element(): HTMLElement {
    return this.fixture.nativeElement as HTMLElement;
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
