import { ComponentRef, Provider, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import type { ViewDidEnter } from '@ionic/angular';

import { BeanArchiveFlow } from '../app/beans/bean-archive/bean-archive-flow';
import { BrewSurroundings } from '../brew-session/__tests__/brew-surroundings';
import type { MachineStub } from '../brew-session/__tests__/machine-stubs';
import { Bean } from '../classes/bean/bean';
import { Brew } from '../classes/brew/brew';
import { BrewFlow } from '../classes/brew/brewFlow';
import { Mill } from '../classes/mill/mill';
import { Preparation } from '../classes/preparation/preparation';
import { ServerBrew } from '../classes/server/brew/brew';
import { Settings } from '../classes/settings/settings';
import { BREW_ACTION } from '../enums/brews/brewAction';
import { PREPARATION_STYLE_TYPE } from '../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../enums/preparations/preparationTypes';
import { IBean } from '../interfaces/bean/iBean';
import { IBrew } from '../interfaces/brew/iBrew';
import { BrewTrackingService } from '../services/brewTracking/brew-tracking.service';
import { ServerCommunicationService } from '../services/serverCommunication/server-communication.service';
import { UIAnalytics } from '../services/uiAnalytics';
import { UIBrewStorage } from '../services/uiBrewStorage';
import { UIHealthKit } from '../services/uiHealthKit';
import { UIPreparationHelper } from '../services/uiPreparationHelper';
import { VisualizerService } from '../services/visualizerService/visualizer-service.service';
import { BrewActionRunner } from '../stores/brews/brew-action-runner';
import { jsonCopy } from '../stores/core/read-only';
import type { BrewFormClass, BrewFormPage } from './brew-form-page';
import { BrewForm } from './brew-screen-drivers';
import { advance, settle } from './fake-clock';
import { withUuid } from './stored-entries';

/** Building the form, starting its timer and the countdown before a save take less. */
const LONGEST_WAIT_MS = 10_000;
const STEP_MS = 10;
/** What nobody waits for after a save, such as an upload, is over by then. */
const AFTERWARDS_MS = 1000;

/** Who was told what once a brew was stored. */
export interface FollowUps {
  /** Uuids of the brews the machine was told of. */
  readonly machine: string[];
  /** Uuids of the brews uploaded to Visualizer. */
  readonly visualizer: string[];
  /** Grams of caffeine for Apple Health. */
  readonly caffeine: number[];
  /** Names of the beans that have an opening date. */
  readonly opened: string[];
  /** What the roaster of a scanned bean got. */
  readonly roaster: Pick<ServerBrew, 'brew_id' | 'bean'>[];
  /** Names of the beans whose emptied package the user was asked about. */
  readonly asked: string[];
  /** The kinds of events in the usage statistics. */
  readonly statistics: string[];
  readonly toasts: string[];
  readonly messages: string[];
}

/** Values of a graph, enough for the app to keep it. */
export function recordedFlow(grams = 36): BrewFlow {
  const flow = new BrewFlow();
  flow.weight.push({
    timestamp: '00:00:01.000',
    brew_time: '1',
    actual_weight: grams,
    old_weight: 0,
    actual_smoothed_weight: grams,
    old_smoothed_weight: 0,
    calculated_real_flow: 0,
    not_mutated_weight: grams,
  });
  return flow;
}

/**
 * Saves brews as the app does: its forms, storages and helpers are the real
 * ones, on a database and a disk in memory. What leaves the app and what the
 * user is told is kept in `followUps()`. How a form is started and saved is
 * known only to `brew-screen-drivers.ts`.
 *
 * Stored are two beans without an opening date, "Kenya", scanned and with 20 g
 * in its package, and "Brazil", and the brew "last" of 9 g of each.
 */
export class BrewSaveHarness {
  private readonly around = new BrewSurroundings();
  public readonly db = this.around.db;
  public readonly disk = this.around.disk;
  /** Changed before `start()`. */
  public readonly settings = new Settings();
  public readonly preparation = new Preparation();
  /** The grams in the package of each bean, changed before `start()`. */
  public readonly packages = { kenya: 20, brazil: 250 };
  /** When the caffeine was taken, for each entry of `caffeine`. */
  public readonly caffeineAt: Date[] = [];
  /** The note as Visualizer got it, for each entry of `visualizer`. */
  public readonly uploadedNotes: string[] = [];
  /** The shot each entry of `visualizer` replaces there, '' for a new one. */
  public readonly replacedShots: string[] = [];
  private readonly told: Omit<FollowUps, 'opened' | 'toasts' | 'messages'> = {
    machine: [],
    visualizer: [],
    caffeine: [],
    roaster: [],
    asked: [],
    statistics: [],
  };
  private machine: MachineStub | undefined;
  private changesOfLast: object = {};
  private fixture: ComponentFixture<unknown> | undefined;
  private form: BrewFormPage | undefined;

  /** With the form that the app opens, or with that of a spec for this one alone. */
  constructor(private readonly driver: BrewFormClass = BrewForm) {
    Object.assign(this.settings, {
      visualizer_active: true,
      visualizer_upload_automatic: true,
      track_caffeine_consumption: true,
    });
    this.settings.bean_manage_parameters.openDate = true;
    this.settings.manage_parameters.set_last_coffee_brew = true;
    Object.assign(this.preparation, {
      name: 'Lever',
      type: PREPARATION_TYPES.PORTAFILTER,
      style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
    });
    this.preparation.config.uuid = 'lever';
  }

  /**
   * Stores the data and reads it, as the app does at its start. `instead` takes the place of
   * what is left out around the form.
   */
  public async start(instead: readonly Provider[] = []): Promise<void> {
    await this.around.setUp(this.stored(), [
      ...this.driver.providers(this.around),
      ...this.outside(),
      ...instead,
    ]);
    this.listen();
  }

  /** Ends the test. */
  public close(): void {
    this.fixture?.destroy();
    this.around.tearDown();
  }

  public followUps(): FollowUps {
    return {
      ...this.told,
      statistics: [...new Set(this.told.statistics)],
      toasts: this.around.toasts,
      messages: this.around.alerts,
      opened: this.beans()
        .filter((bean) => bean.openDate)
        .map((bean) => bean.name),
    };
  }

  public beans(): IBean[] {
    return this.db.entries<IBean>('BEANS');
  }

  public brews(): IBrew[] {
    return this.db.entries<IBrew>('BREWS');
  }

  /**
   * The form of a new brew, of one that repeats the brew "last", or of one that a link has
   * brought a curve for.
   */
  public async openNew(way: 'new' | 'repeat' | 'link' = 'new'): Promise<void> {
    const inputs = {
      new: () => ({}),
      repeat: () => ({ brew_template: this.lastBrew() }),
      link: () => ({ brew_flow_preset: recordedFlow() }),
    };
    await this.show(this.driver.ofNew, inputs[way]());
  }

  /** The form of the brew "last". */
  public async openEdit(): Promise<void> {
    await this.show(this.driver.ofStored, { brew: this.lastBrew() });
  }

  /** Something of the page that is open, such as a class that only it provides. */
  public get<T>(token: Type<T>): T {
    return this.fixture.debugElement.injector.get(token);
  }

  /** Puts a graph into the open form, as a connected scale does. */
  public record(flow = recordedFlow()): void {
    this.form.record(flow);
  }

  /** The time in the field "Brew time of day", ISO. */
  public async shownTime(): Promise<string> {
    await advance();
    return this.form.madeAt();
  }

  /** The user taps "Save"; resolves once all that follows is done. */
  public async save(): Promise<void> {
    await settle(this.form.save());
    await advance(AFTERWARDS_MS);
  }

  /** The user taps "Save" twice in a row in the bar, which has it once the timer ran. */
  public async saveInBarTwice(): Promise<void> {
    await this.brew();
    this.form.press('save');
    this.form.press('save');
    await until(() => this.formClosed());
    await advance(AFTERWARDS_MS);
  }

  /** The user taps "Start timer". */
  public async startTimer(): Promise<void> {
    this.form.press('start');
    await until(() => this.form.runs());
  }

  /** The timer runs for five seconds, from "Start timer" to "Done". */
  public async brew(): Promise<void> {
    await this.startTimer();
    await advance(5000);
    this.form.press('finish');
    await advance();
  }

  /** The timer runs and stops, and nobody ends the countdown after it. */
  public async brewUntilItSavesItself(): Promise<void> {
    await this.startTimer();
    this.form.press('finish');
    await until(() => this.formClosed() || this.around.alerts.length > 0);
    await advance(AFTERWARDS_MS);
  }

  /** "Quick repeat" in the menu of the brew "last". */
  public async quickRepeat(): Promise<void> {
    await settle(
      TestBed.inject(BrewActionRunner).run(
        BREW_ACTION.FAST_REPEAT,
        this.lastBrew(),
      ),
    );
    await advance(AFTERWARDS_MS);
  }

  public formClosed(): boolean {
    const { ofNew, ofStored } = this.driver;
    return [ofNew, ofStored].some(({ COMPONENT_ID }) =>
      this.around.closed.includes(COMPONENT_ID),
    );
  }

  /** How often the app itself has opened the form of a new brew, as with "+". */
  public formsOpened(): number {
    const { COMPONENT_ID } = this.driver.ofNew;
    return this.around.opened.filter((id) => id === COMPONENT_ID).length;
  }

  /** Connects a machine to the preparation, with which "last" was brewed, before `start()`. */
  public connect(machine: MachineStub): void {
    this.machine = machine;
    this.preparation.type = machine.type;
    Object.assign(
      this.preparation.connectedPreparationDevice,
      machine.connection,
    );
    machine.install();
  }

  /** The brew "last" is another one in these values, before `start()`. */
  public lastBrewHas(values: object): void {
    this.changesOfLast = values;
  }

  /** Shows a form as a dialog; resolves once it has filled itself in. */
  private async show(
    form: BrewFormClass['ofNew'],
    inputs: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    const fixture = TestBed.createComponent(form);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    this.fixture = fixture;
    void this.around.openDialog(
      form.COMPONENT_ID,
      fixture.nativeElement as HTMLElement,
    );
    this.form = new this.driver(fixture.componentRef as ComponentRef<never>);
    // As Ionic tells it once the form has come in.
    (fixture.componentInstance as Partial<ViewDidEnter>).ionViewDidEnter?.();
    await until(() => this.form.filled());
  }

  private lastBrew(): Brew {
    return TestBed.inject(UIBrewStorage).getEntryByUUID('last');
  }

  private stored(): Record<string, unknown[]> {
    return jsonCopy({
      SETTINGS: [this.settings],
      PREPARATION: [this.preparation],
      MILL: [withUuid(new Mill(), 'mill', { name: 'Mill' })],
      BEANS: [
        withUuid(new Bean(), 'kenya', {
          name: 'Kenya',
          roaster: 'Roaster',
          weight: this.packages.kenya,
          qr_code: 'scanned',
        }),
        withUuid(new Bean(), 'brazil', {
          name: 'Brazil',
          weight: this.packages.brazil,
        }),
      ],
      BREWS: [
        withUuid(new Brew(), 'last', {
          bean: 'kenya',
          method_of_preparation: 'lever',
          mill: 'mill',
          grind_weight: 18,
          note: 'Sweet',
          bean_parts: [
            { bean: 'kenya', grind_weight: 9 },
            { bean: 'brazil', grind_weight: 9 },
          ],
          ...(this.machine && {
            preparationDeviceBrew: {
              type: this.machine.connection.type,
              params: this.machine.brewParams,
            },
          }),
          ...this.changesOfLast,
        }),
      ],
    });
  }

  /** The steps that are part of a real service are kept from there. */
  private listen(): void {
    const { machine, asked } = this.told;
    spyOn(
      TestBed.inject(UIPreparationHelper),
      'doMachineSpecificSyncs',
    ).and.callFake((brew) => {
      machine.push(brew.config.uuid);
      return Promise.resolve();
    });
    spyOn(TestBed.inject(BeanArchiveFlow), 'archiveEmptied').and.callFake(
      (bags) => {
        asked.push(...bags.map(({ bean }) => bean.name));
        return Promise.resolve(bags.length > 0);
      },
    );
  }

  /** What the app reaches outside itself. */
  private outside(): Provider[] {
    const { visualizer, caffeine, roaster, statistics } = this.told;
    return [
      BrewTrackingService,
      {
        provide: VisualizerService,
        useValue: {
          uploadToVisualizer: (brew: Brew) => {
            visualizer.push(brew.config.uuid);
            this.uploadedNotes.push(brew.note);
            this.replacedShots.push(brew.customInformation.visualizer_id);
            return Promise.resolve();
          },
        },
      },
      {
        provide: UIHealthKit,
        useValue: {
          trackCaffeineConsumption: (grams: number, at: Date) => {
            caffeine.push(Number(grams.toFixed(3)));
            this.caffeineAt.push(at);
          },
        },
      },
      {
        provide: ServerCommunicationService,
        useValue: {
          trackBrew: ({ brew_id, bean }: ServerBrew) => {
            roaster.push({ brew_id, bean });
            return Promise.resolve();
          },
        },
      },
      {
        provide: UIAnalytics,
        useValue: {
          trackEvent: (_category: string, action: string) =>
            statistics.push(action),
          trackBulkEvents: (events: { action: string }[]) => {
            statistics.push(...events.map(({ action }) => action));
            return Promise.resolve();
          },
        },
      },
    ];
  }
}

async function until(reached: () => boolean): Promise<void> {
  await advance();
  for (let waited = 0; !reached(); waited += STEP_MS) {
    if (waited > LONGEST_WAIT_MS) {
      throw new Error('Waited in vain');
    }
    await advance(STEP_MS);
  }
}
