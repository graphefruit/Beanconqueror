import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import { BaristaPage } from '../../app/baristamode/barista/barista.page';
import { BrewAddComponent } from '../../app/brew/brew-add/brew-add.component';
import { BrewFlowComponent } from '../../app/brew/brew-flow/brew-flow.component';
import { PreparationModalSelectComponent } from '../../app/preparation/preparation-modal-select/preparation-modal-select.component';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { sleep } from '../../classes/devices';
import { BrewBrewingGraphComponent } from '../../components/brews/brew-brewing-graph/brew-brewing-graph.component';
import { REFERENCE_GRAPH_TYPE } from '../../enums/brews/referenceGraphType';
import { BrewBarAction, BrewBarButtons } from '../../interfaces/brew/brew-bar';
import { IBaristamodeBrew } from '../../interfaces/brew/iBaristamodeBrew';
import { IBrew } from '../../interfaces/brew/iBrew';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { IntentHandlerService } from '../../services/intentHandler/intent-handler.service';
import { UIHelper } from '../../services/uiHelper';
import {
  advance,
  drainMicrotasks,
  suspendFor,
} from '../../test-utils/fake-clock';
import type {
  BrewField,
  BrewResult,
  BrewSessionDriver,
  BrewSetup,
  Recording,
  SavedBrew,
} from './brew-session-driver';
import {
  BrewSurroundings,
  METHOD,
  OTHER_METHOD,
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
};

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

  public async open(setup: BrewSetup): Promise<void> {
    this.around = new BrewSurroundings(setup.inBrowser, setup.voiceOver);
    await this.around.setUp(storedData(setup));
    if (setup.voiceOver) {
      this.around.speakEnglish();
    }
    this.machine = setup.machine ?? setup.otherMethod?.machine;
    this.machine?.install();
    this.pressure = setup.pressure;
    if (this.pressure) {
      this.around.setPressure(this.pressure);
    }
    if (setup.scale) {
      await this.connectScale(setup.scale);
    }
    this.fixture = TestBed.createComponent<BrewAddComponent | BaristaPage>(
      setup.mode === 'form' ? BrewAddComponent : BaristaPage,
      // The app looks for the form by its tag.
      { inferTagName: true },
    );
    if (this.page instanceof BrewAddComponent) {
      this.showInDialog(this.page, setup);
    }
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
    if (!loaded) {
      throw new Error('The brew was not ready in time');
    }
    this.graph = this.page.brewBrewing.brewBrewingGraphEl;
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
  }

  public focused(): BrewBarAction | undefined {
    const { activeElement } = document;
    return this.bar().contains(activeElement)
      ? (activeElement.getAttribute('data-action') as BrewBarAction)
      : undefined;
  }

  public async enter(field: BrewField, text: string): Promise<void> {
    const input = await this.field(field);
    input.value = text;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await advance();
  }

  public async enterTime(seconds: number): Promise<void> {
    this.find('brew-timer ion-input', 'field for the time of the brew').click();
    await advance();
    const displayingTime = new Date(2026, 0, 15, 0, 0, seconds).toISOString();
    this.around.closeDialog('datetime-popover', { data: { displayingTime } });
    await advance();
  }

  public async shown(field: BrewField): Promise<string> {
    // The time of the brew is written into its field half a second after a reset.
    await advance(500);
    return (await this.field(field)).value;
  }

  public async changeMethod(): Promise<void> {
    // It opens the list of the methods instead of the native choice.
    [...this.element.querySelectorAll('ion-select')]
      .find(({ label }) => label === 'BREW_DATA_PREPARATION_METHOD')
      .click();
    await advance();
    this.around.closeDialog(PreparationModalSelectComponent.COMPONENT_ID, {
      data: { selected_values: [OTHER_METHOD] },
    });
    await this.wait(1000);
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

  public async sleep(ms: number): Promise<void> {
    suspendFor(ms);
    await advance();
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

  public answerQuestions(answer: 'yes' | 'no'): void {
    this.around.answer = answer === 'yes' ? 'YES' : 'NO';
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
      toScale: this.scale?.commands ?? [],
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

  private get page(): BrewAddComponent | BaristaPage {
    return this.fixture.componentInstance;
  }

  private get element(): HTMLElement {
    return this.fixture.nativeElement as HTMLElement;
  }

  /** Tells the form what Ionic tells the content of a dialog, and takes it away once that is closed. */
  private showInDialog(
    form: BrewAddComponent,
    { compareWith, closingTakes = 0 }: BrewSetup,
  ): void {
    form.brew_flow_preset = compareWith;
    void this.around
      .openDialog(BrewAddComponent.COMPONENT_ID, this.element)
      .then(async () => {
        form.ionViewWillLeave();
        if (closingTakes > 0) {
          await sleep(closingTakes);
        }
        this.fixture.destroy();
      });
    form.ionViewDidEnter();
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
    const label = TestBed.inject(TranslateService).instant(name) as string;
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

  private reportWeight(): void {
    if (this.scaleConnected) {
      this.scale.report();
    }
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

  private find(selector: string, what: string): HTMLElement {
    const found = this.element.querySelector<HTMLElement>(selector);
    if (!found) {
      throw new Error(`There is no ${what}`);
    }
    return found;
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
    const file = this.around.files.get(path);
    return file === undefined ? undefined : (JSON.parse(file) as BrewFlow);
  }
}
