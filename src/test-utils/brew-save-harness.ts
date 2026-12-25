import { Provider } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { BrewAddComponent } from '../app/brew/brew-add/brew-add.component';
import { BrewEditComponent } from '../app/brew/brew-edit/brew-edit.component';
import { BrewSurroundings } from '../brew-session/__tests__/brew-surroundings';
import type { MachineStub } from '../brew-session/__tests__/machine-stubs';
import { Bean } from '../classes/bean/bean';
import { Brew } from '../classes/brew/brew';
import { BrewFlow } from '../classes/brew/brewFlow';
import { Mill } from '../classes/mill/mill';
import { Preparation } from '../classes/preparation/preparation';
import { ServerBrew } from '../classes/server/brew/brew';
import { Settings } from '../classes/settings/settings';
import { BrewBarComponent } from '../components/ui/brew-bar/brew-bar.component';
import { TransformDateDirective } from '../directive/transform-date';
import { BREW_ACTION } from '../enums/brews/brewAction';
import { PREPARATION_STYLE_TYPE } from '../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../enums/preparations/preparationTypes';
import { IBean } from '../interfaces/bean/iBean';
import { IBrew } from '../interfaces/brew/iBrew';
import { BrewTrackingService } from '../services/brewTracking/brew-tracking.service';
import { ServerCommunicationService } from '../services/serverCommunication/server-communication.service';
import { UIAnalytics } from '../services/uiAnalytics';
import { UIBrewHelper } from '../services/uiBrewHelper';
import { UIBrewStorage } from '../services/uiBrewStorage';
import { UIHealthKit } from '../services/uiHealthKit';
import { UIPreparationHelper } from '../services/uiPreparationHelper';
import { VisualizerService } from '../services/visualizerService/visualizer-service.service';
import { BrewActionRunner } from '../stores/brews/brew-action-runner';
import { jsonCopy } from '../stores/core/read-only';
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
 * user is told is kept in `followUps()`. How a form is opened and saved is
 * known only here.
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
  private fixture:
    ComponentFixture<BrewAddComponent | BrewEditComponent> | undefined;

  constructor() {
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

  /** Stores the data and reads it, as the app does at its start. */
  public async start(): Promise<void> {
    await this.around.setUp(this.stored(), this.outside());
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

  /** The form of a new brew, or of one that repeats the brew "last". */
  public async openNew(way: 'new' | 'repeat' = 'new'): Promise<void> {
    const fixture = TestBed.createComponent(BrewAddComponent);
    if (way === 'repeat') {
      fixture.componentInstance.brew_template = this.lastBrew();
    }
    await this.show(fixture, BrewAddComponent.COMPONENT_ID);
  }

  /** The form of the brew "last". */
  public async openEdit(): Promise<void> {
    const fixture = TestBed.createComponent(BrewEditComponent);
    fixture.componentInstance.brew = this.lastBrew();
    await this.show(fixture, BrewEditComponent.COMPONENT_ID);
  }

  /** Puts a graph into the open form, as a connected scale does. */
  public record(flow = recordedFlow()): void {
    const { brewBrewing } = this.fixture.componentInstance;
    brewBrewing.brewBrewingGraphEl.session().load({ measured: {}, flow });
    brewBrewing.checkChanges();
  }

  /** The time in the field "Creation Date", ISO. */
  public async shownTime(): Promise<string> {
    await advance();
    return this.fixture.debugElement
      .queryAll(By.directive(TransformDateDirective))
      .map((field) => field.injector.get(TransformDateDirective))
      .find(({ transformDate }) => transformDate !== 'timer').data;
  }

  /** The user taps "Save"; resolves once all that follows is done. */
  public async save(): Promise<void> {
    const form = this.fixture.componentInstance;
    await settle(
      form instanceof BrewAddComponent ? form.finish() : form.updateBrew(),
    );
    await advance(AFTERWARDS_MS);
  }

  /** The user taps "Save" in the bar below a new brew, twice in a row. */
  public async saveInBarTwice(): Promise<void> {
    const bar = this.fixture.debugElement.query(By.directive(BrewBarComponent))
      .componentInstance as BrewBarComponent;
    bar.pressed.emit('save');
    bar.pressed.emit('save');
    await until(() => this.formClosed());
    await advance(AFTERWARDS_MS);
  }

  /** The user taps "Start timer". */
  public async startTimer(): Promise<void> {
    const { brewBrewing } = this.fixture.componentInstance;
    brewBrewing.barPressed('start');
    await until(() => brewBrewing.timer.isTimerRunning());
  }

  /** The timer runs for five seconds, from "Start timer" to "Done". */
  public async brew(): Promise<void> {
    await this.startTimer();
    await advance(5000);
    this.fixture.componentInstance.brewBrewing.barPressed('finish');
    await advance();
  }

  /** The timer runs and stops, and nobody ends the countdown after it. */
  public async brewUntilItSavesItself(): Promise<void> {
    await this.startTimer();
    this.fixture.componentInstance.brewBrewing.barPressed('finish');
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
    return [BrewAddComponent, BrewEditComponent].some((form) =>
      this.around.closed.includes(form.COMPONENT_ID),
    );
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

  /** Shows a form as a dialog; resolves once it has filled itself in. */
  private async show(
    fixture: ComponentFixture<BrewAddComponent | BrewEditComponent>,
    id: string,
  ): Promise<void> {
    this.fixture = fixture;
    void this.around.openDialog(id, fixture.nativeElement as HTMLElement);
    const filled = spyOn(
      fixture.componentInstance,
      'brewLoaded',
    ).and.callThrough();
    await until(() => filled.calls.any());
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
          weight: 20,
          qr_code: 'scanned',
        }),
        withUuid(new Bean(), 'brazil', { name: 'Brazil', weight: 250 }),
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
    const helper = TestBed.inject(UIBrewHelper);
    spyOn(
      helper,
      'checkIfBeanPackageIsConsumedTriggerMessageAndArchive',
    ).and.callFake((bean: Bean) => {
      if (helper.checkIfBeanPackageIsConsumed(bean)) {
        asked.push(bean.name);
      }
      return Promise.resolve();
    });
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
