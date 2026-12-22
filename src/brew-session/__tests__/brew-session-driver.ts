import { ComponentFixture, TestBed } from '@angular/core/testing';

import { BaristaPage } from '../../app/baristamode/barista/barista.page';
import { BrewAddComponent } from '../../app/brew/brew-add/brew-add.component';
import { Bean } from '../../classes/bean/bean';
import { Brew } from '../../classes/brew/brew';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { Mill } from '../../classes/mill/mill';
import { Preparation } from '../../classes/preparation/preparation';
import { Settings } from '../../classes/settings/settings';
import type {
  BrewBarAction,
  BrewBarButtons,
} from '../../components/ui/brew-bar/brew-bar.component';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { IBaristamodeBrew } from '../../interfaces/brew/iBaristamodeBrew';
import { IBrew } from '../../interfaces/brew/iBrew';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { ISettings } from '../../interfaces/settings/iSettings';
import { jsonCopy } from '../../stores/core/read-only';
import { advance } from '../../test-utils/fake-clock';
import { BrewSurroundings } from './brew-surroundings';
import { MachineStub } from './machine-stubs';
import { RecordedPressure, RecordedScale } from './recorded-devices';

/** Readings of a brew, `[ms, value]` from its start: grams as the scale sent them, and bar. */
export interface Recording {
  readonly readings?: readonly (readonly number[])[];
  readonly pressure?: readonly (readonly number[])[];
}

export interface BrewSetup {
  /** A new brew in the form, or the page of the barista mode. */
  readonly mode: 'form' | 'barista';
  readonly style: PREPARATION_STYLE_TYPE;
  readonly machine?: MachineStub;
  readonly scale?: RecordedScale;
  readonly pressure?: RecordedPressure;
  /** What differs from the settings of a new installation. */
  readonly settings?: Partial<ISettings>;
  /** The app runs in a browser, where it makes readings up in place of the devices. */
  readonly inBrowser?: boolean;
  /** Grams of coffee, typed in before the start. */
  readonly dose?: number;
}

export interface SavedBrew<T> {
  readonly brew: T;
  /** Its graph, read from the file the brew names; undefined without one. */
  readonly flow: BrewFlow | undefined;
}

export interface BrewResult {
  /** The values of the brew now. */
  readonly brew: Readonly<Brew>;
  /** What is recorded of it so far, in the format of the graph files. */
  readonly flow: BrewFlow;
  readonly brews: readonly SavedBrew<IBrew>[];
  readonly shots: readonly SavedBrew<IBaristamodeBrew>[];
  /** The stored settings of the machine, with the lags it learned. */
  readonly machine: Readonly<Record<string, unknown>>;
  readonly toScale: readonly string[];
  readonly toSensor: readonly string[];
  /** Commands with the time since the recording played last began. */
  readonly toMachine: readonly (readonly [ms: number, command: string])[];
  readonly messages: readonly string[];
  readonly waits: readonly string[];
  readonly said: readonly string[];
  /** Ids of the dialogs that were opened. */
  readonly dialogs: readonly string[];
  /** The form closed itself. */
  readonly closed: boolean;
}

/**
 * Drives a whole brew from the outside: devices, settings, readings over time
 * and taps go in; the brew, the commands to the devices and the messages come
 * out. A test knows nothing of what is in between, so it stays the same when
 * the parts that run the brew are built anew; only the driver changes.
 */
export interface BrewSessionDriver {
  open(setup: BrewSetup): Promise<void>;
  /** What the bar at the foot of the form offers. */
  buttons(): BrewBarButtons;
  press(action: BrewBarAction): Promise<void>;
  /** Plays the readings between `from` and `to`; the clock runs with them. */
  play(
    recording: Recording,
    part?: { readonly from?: number; readonly to?: number },
  ): Promise<void>;
  /** Lets time pass; connected devices go on reporting what they last had. */
  wait(ms: number): Promise<void>;
  connectScale(scale: RecordedScale): Promise<void>;
  disconnectScale(): Promise<void>;
  answerSaveCountdown(role: 'cancel' | 'save'): Promise<void>;
  result(): BrewResult;
  /** Ends the test; returns what the app logged as an error, so that a swallowed one shows. */
  close(): readonly string[];
}

/** Scales and sensors report about ten times a second. */
const REPORT_EVERY_MS = 100;
/** More frames than the app needs to build the form. */
const FRAMES_TO_BUILD = 60;
/** Taring, connecting and the first look at a machine take less. */
const OPENING_MS = 2000;
const METHOD = 'method';

/** A stored entry: plain data with a uuid. */
function stored<T extends { config: { uuid: string } }>(
  entry: T,
  uuid: string,
): T {
  entry.config.uuid = uuid;
  return jsonCopy(entry);
}

/** The database of someone with one bean, one grinder and one method. */
function storedData(setup: BrewSetup): Record<string, unknown[]> {
  const { machine } = setup;
  const settings = Object.assign(
    new Settings(),
    { scale_id: 'scale' },
    setup.settings,
  );
  const method: Preparation = Object.assign(new Preparation(), {
    name: 'Method',
    style_type: setup.style,
    type: machine?.type ?? PREPARATION_TYPES.CUSTOM_PREPARATION,
  });
  Object.assign(method.connectedPreparationDevice, machine?.connection);
  // A new brew takes the settings of the machine from the brew before.
  const before = Object.assign(new Brew(), {
    method_of_preparation: METHOD,
    preparationDeviceBrew: {
      type: machine?.connection.type,
      params: machine?.brewParams,
    },
  });
  return {
    SETTINGS: [stored(settings, 'settings')],
    BEANS: [stored(Object.assign(new Bean(), { name: 'Bean' }), 'bean')],
    MILL: [stored(Object.assign(new Mill(), { name: 'Grinder' }), 'mill')],
    PREPARATION: [stored(method, METHOD)],
    BREWS: machine && setup.mode === 'form' ? [stored(before, 'before')] : [],
  };
}

/** Runs the brew form and the page of the barista mode as they are rendered. */
class RenderedBrewDriver implements BrewSessionDriver {
  private around: BrewSurroundings | undefined;
  private fixture: ComponentFixture<BrewAddComponent | BaristaPage> | undefined;
  private machine: MachineStub | undefined;
  private scale: RecordedScale | undefined;
  private pressure: RecordedPressure | undefined;
  private scaleConnected = false;
  private playedFrom = 0;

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
    this.fixture = TestBed.createComponent<BrewAddComponent | BaristaPage>(
      setup.mode === 'form' ? BrewAddComponent : BaristaPage,
    );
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
    this.page.data.grind_weight = setup.dose ?? 0;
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
    // Taring, the start delay, resetting and saving show a message to wait.
    for (let step = 0; step < 100 && this.around.busy; step++) {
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

  public result(): BrewResult {
    const { around, page } = this;
    return {
      brew: page.data,
      flow: page.brewBrewing.brewBrewingGraphEl.flow_profile_raw,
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
      dialogs: around.opened,
      closed: around.closed.includes(BrewAddComponent.COMPONENT_ID),
    };
  }

  public close(): readonly string[] {
    this.fixture?.destroy();
    this.around?.tearDown();
    return this.around?.errors ?? [];
  }

  private get page(): BrewAddComponent | BaristaPage {
    return this.fixture.componentInstance;
  }

  private reportWeight(): void {
    if (this.scaleConnected) {
      this.scale.report();
    }
  }

  private bar(): Element {
    const bar = (this.fixture.nativeElement as HTMLElement).querySelector(
      'app-brew-bar [role=region]',
    );
    if (!bar) {
      throw new Error('There is no bar with the buttons of the brew');
    }
    return bar;
  }

  private withFlow<T extends { flow_profile: string }>(brew: T): SavedBrew<T> {
    const file = this.around.files.get(brew.flow_profile);
    return {
      brew,
      flow: file === undefined ? undefined : (JSON.parse(file) as BrewFlow),
    };
  }
}

/** The driver of what runs a brew today. */
export function brewSessionDriver(): BrewSessionDriver {
  return new RenderedBrewDriver();
}
