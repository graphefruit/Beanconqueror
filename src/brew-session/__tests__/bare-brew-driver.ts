import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Brew } from '../../classes/brew/brew';
import type { BrewFlow } from '../../classes/brew/brewFlow';
import type {
  BrewBarAction,
  BrewBarButtons,
} from '../../interfaces/brew/brew-bar';
import type { IBrew } from '../../interfaces/brew/iBrew';
import { jsonCopy } from '../../stores/core/read-only';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { advance } from '../../test-utils/fake-clock';
import { STORED_BREW } from '../../test-utils/stored-entries';
import type {
  BrewEvent,
  BrewReading,
  BrewState,
  LoadedShot,
  Measured,
  WeightStop,
} from '../brew-session';
import { openForFormerForm } from '../brew-sessions.service';
import { modeOfFormerForm, type FormerFormSession } from '../former-form';
import { chosenMachine } from '../rules/machine-capabilities';
import { shotStart } from '../rules/start-rules';
import type {
  BrewResult,
  BrewSessionDriver,
  BrewSetup,
  Recording,
} from './brew-session-driver';
import { BrewSurroundings, storedData } from './brew-surroundings';
import { MachineAtMethod } from './machine-at-method';
import type { MachineStub } from './machine-stubs';
import { PlayedDevices } from './played-devices';
import type { RecordedScale } from './recorded-devices';

/** As long as the form takes until its brew is ready, so that both begin at the same moment. */
const OPENING_MS = 2000;
/** What the app does only once after a brew was left is over by then. */
const AFTERWARDS_MS = 6000;

type Bare = Pick<
  BrewSessionDriver,
  | 'askAt'
  | 'buttons'
  | 'close'
  | 'connectScale'
  | 'disconnectScale'
  | 'events'
  | 'leave'
  | 'measured'
  | 'open'
  | 'play'
  | 'press'
  | 'reading'
  | 'readings'
  | 'result'
  | 'running'
  | 'sources'
  | 'state'
  | 'stopsAt'
  | 'tap'
  | 'wait'
>;

/** What is stored of a brew that its devices have measured. */
function shotOf(brew: IBrew, flow: BrewFlow | undefined): LoadedShot {
  return {
    measured: {
      time: {
        seconds: brew.brew_time,
        milliseconds: brew.brew_time_milliseconds,
      },
      water: brew.brew_quantity,
      beverage: brew.brew_beverage_quantity,
    },
    // A copy: what is recorded goes into it.
    flow: flow && jsonCopy(flow),
  };
}

/**
 * Plays whole brews on a session that nobody shows: with the app around it, its drivers and the
 * stubs of the machines, but without form, timer and graph. What it hands out is what a new screen
 * would have to go by.
 */
class BareBrewDriver implements Bare {
  private readonly around = new BrewSurroundings();
  private readonly devices = new PlayedDevices();
  private readonly told: BrewReading[] = [];
  private readonly toldEvents: BrewEvent[] = [];
  private machine: MachineStub | undefined;
  private method: MachineAtMethod | undefined;
  /** Everything of the brew ends with it, as with a page. */
  private screen: EnvironmentInjector | undefined;
  private session: FormerFormSession | undefined;
  /** The brew that is edited. */
  private stored: IBrew | undefined;
  private dose = 0;

  public async open(setup: BrewSetup): Promise<void> {
    if (setup.devices || setup.inBrowser) {
      throw new Error('A brew without recorded devices takes the form');
    }
    await this.around.setUp(storedData(setup));
    this.machine = setup.machine;
    this.machine?.install();
    this.stored = this.around.db.entry<IBrew>('BREWS', STORED_BREW);
    this.dose = setup.dose ?? this.stored?.grind_weight ?? 0;
    this.devices.pressure = setup.pressure;
    if (setup.pressure) {
      this.around.setPressure(setup.pressure);
    }
    if (setup.scale) {
      await this.connectScale(setup.scale);
    }
    await this.openSession(setup);
    this.devices.playedFrom = Date.now();
  }

  /** As in the form, it goes on once nobody has to wait for a device any more. */
  public async press(action: BrewBarAction): Promise<void> {
    await this.tap(action);
    while (this.session.busy()?.why === 'scale') {
      await this.wait(100);
    }
    if (action === 'reset') {
      // As long as the form takes, which shows a message until the devices are set back.
      await this.wait(900);
    }
  }

  public async tap(action: BrewBarAction): Promise<void> {
    switch (action) {
      case 'start':
      case 'waitForMachine':
        void this.session.start('button');
        break;
      case 'waitForScale':
        void this.session.waitForScale();
        break;
      case 'stopWaiting':
        this.session.stopWaiting();
        break;
      case 'save':
        this.session.endForSaving();
        break;
      case 'finish':
        this.session.stop('button');
        break;
      case 'resume':
        this.session.resume('button');
        break;
      case 'reset':
        void this.session.reset();
        break;
      case 'bloom':
        this.session.mark('bloom');
        break;
      case 'drip':
        this.session.mark('firstDrip');
        break;
      case 'tare':
        void this.session.parts.scaleLink.tare();
        break;
      default:
        throw new Error(`A brew without a form has no "${action}" yet`);
    }
    await advance();
  }

  /** What the bar would offer, as far as the session says so. */
  public buttons(): BrewBarButtons {
    const machine = chosenMachine(this.method.connection(), this.method.choice);
    return {
      phase: this.state().phase as BrewBarButtons['phase'],
      side: [],
      main: shotStart(machine) === 'machine' ? 'waitForMachine' : 'start',
    };
  }

  public play(
    recording: Recording,
    part?: { readonly from?: number; readonly to?: number },
  ): Promise<void> {
    return this.devices.play(recording, part);
  }

  public wait(ms: number): Promise<void> {
    return this.devices.wait(ms);
  }

  public async connectScale(scale: RecordedScale): Promise<void> {
    this.devices.scale = scale;
    this.devices.scaleConnected = true;
    this.around.setScale(scale);
    await advance();
  }

  public async disconnectScale(): Promise<void> {
    this.devices.scaleConnected = false;
    this.around.setScale(null);
    await advance();
  }

  public state(): BrewState {
    return this.session.state();
  }

  public stopsAt(): WeightStop | null {
    return this.session.stopsAt();
  }

  public events(): readonly BrewEvent[] {
    return [...this.toldEvents];
  }

  public askAt(kind: BrewEvent['kind'], action: 'finish' | 'reset'): void {
    const asked = this.session.events$.subscribe((event) => {
      if (event.kind === kind) {
        asked.unsubscribe();
        this.session.progress.next(() =>
          action === 'reset'
            ? void this.session.reset()
            : this.session.stop('button'),
        );
      }
    });
  }

  public reading(): BrewReading {
    return this.session.readings.latest();
  }

  public readings(): readonly BrewReading[] {
    return [...this.told];
  }

  public measured(): Measured {
    return this.session.measured();
  }

  public sources(): ReturnType<BrewSessionDriver['sources']> {
    return this.session.sources();
  }

  /** Only what comes from the session: a brew has it laid over what was typed. */
  public result(): BrewResult {
    const { parts } = this.session;
    const { devices } = this;
    const known: Partial<BrewResult> = {
      brew: this.brew(),
      flow: parts.recorder.flow,
      machineNotes: parts.machineLink.notes,
      stoppedBy: parts.brewEnd.stoppedBy(),
      toScale: devices.scale?.commands ?? [],
      toSensor: devices.pressure?.commands ?? [],
      toMachine: (this.machine?.received ?? []).map(
        ({ at, command }) => [at - devices.playedFrom, command] as const,
      ),
    };
    return structuredClone(known) as BrewResult;
  }

  public running(): readonly string[] {
    return this.around.running();
  }

  public async leave(): Promise<void> {
    if (!this.screen) {
      return;
    }
    this.session.leave();
    this.screen.destroy();
    this.screen = undefined;
    this.method.giveBack();
    await advance();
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

  private async openSession(setup: BrewSetup): Promise<void> {
    const { mode, style } = setup;
    const isSeries = mode === 'barista';
    const [method] = TestBed.inject(PreparationStore).entries();
    this.method = new MachineAtMethod(
      method as ConstructorParameters<typeof MachineAtMethod>[0],
      this.machine?.brewParams,
      isSeries,
    );
    this.screen = createEnvironmentInjector(
      [],
      TestBed.inject(EnvironmentInjector),
    );
    this.session = runInInjectionContext(this.screen, () =>
      openForFormerForm({
        mode: modeOfFormerForm({ barista: isSeries, edits: mode === 'edit' }),
        machine: this.method,
        plan: () => ({
          style,
          choice: this.method.choice,
          dose: this.dose,
          beverage: 0,
          wants: { bloom: true, firstDrip: true },
          oneOfTwoCups: false,
        }),
        marks: () => {
          const { bloom, firstDrip } = this.measured();
          return [bloom?.seconds ?? 0, firstDrip?.seconds ?? 0];
        },
        clockSetBySession: () => undefined,
        cover: (work) => work(),
        countsDown: () => undefined,
        uncover: () => Promise.resolve(),
        showsTime: () => true,
        timeIsEntered: () => false,
      }),
    );
    this.session.readings.changes$.subscribe((reading) =>
      this.told.push(reading),
    );
    this.session.events$.subscribe((event) => {
      this.toldEvents.push(event);
      if (event.kind === 'resetAtScale') {
        // Whoever is asked says yes, as in the form.
        this.session.progress.next(() => void this.session.reset());
      }
    });
    if (this.stored) {
      this.session.load(shotOf(this.stored, setup.storedGraph));
    }
    await advance();
    // The devices are set back once the machine has answered or not.
    void this.method.connect().then(() => this.session.open());
    await this.wait(OPENING_MS);
  }

  private brew(): Brew {
    const { seconds, milliseconds } = this.session.clock.now();
    const { beverage, bloom, firstDrip, profile, temperature, water } =
      this.measured();
    return Object.assign(new Brew(), {
      grind_weight: this.dose,
      brew_time: seconds,
      brew_time_milliseconds: milliseconds,
      brew_beverage_quantity: beverage ?? 0,
      brew_quantity: water ?? 0,
      brew_temperature: temperature ?? 0,
      pressure_profile: profile ?? '',
      coffee_blooming_time: bloom?.seconds ?? 0,
      coffee_first_drip_time: firstDrip?.seconds ?? 0,
    });
  }
}

/** For the cases that ask for nothing that takes a form, see test() of useBrewSession(). */
export function bareBrewDriver(): BrewSessionDriver {
  return new BareBrewDriver() as Bare as BrewSessionDriver;
}
