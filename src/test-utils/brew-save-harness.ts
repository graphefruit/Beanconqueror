import { HttpClient } from '@angular/common/http';
import {
  EnvironmentProviders,
  Provider,
  provideZonelessChangeDetection,
  signal,
  Type,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';
import { EMPTY } from 'rxjs';

import { BrewAddComponent } from '../app/brew/brew-add/brew-add.component';
import { BrewEditComponent } from '../app/brew/brew-edit/brew-edit.component';
import { Bean } from '../classes/bean/bean';
import { Brew, BrewInstanceHelper } from '../classes/brew/brew';
import { BrewFlow } from '../classes/brew/brewFlow';
import { Mill } from '../classes/mill/mill';
import { Preparation } from '../classes/preparation/preparation';
import { PreparationDeviceType } from '../classes/preparationDevice';
import { ServerBrew } from '../classes/server/brew/brew';
import { Settings } from '../classes/settings/settings';
import { StorageClass } from '../classes/storageClass';
import { BrewBarComponent } from '../components/ui/brew-bar/brew-bar.component';
import { TransformDateDirective } from '../directive/transform-date';
import { BREW_ACTION } from '../enums/brews/brewAction';
import { PREPARATION_STYLE_TYPE } from '../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../enums/preparations/preparationTypes';
import { IBean } from '../interfaces/bean/iBean';
import { IBrew } from '../interfaces/brew/iBrew';
import { Announcer } from '../services/a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { HapticService } from '../services/hapticService/haptic.service';
import { ServerCommunicationService } from '../services/serverCommunication/server-communication.service';
import { TextToSpeechService } from '../services/textToSpeech/text-to-speech.service';
import { ThemeService } from '../services/theme/theme.service';
import { UIAlert } from '../services/uiAlert';
import { UIAnalytics } from '../services/uiAnalytics';
import { UIBeanStorage } from '../services/uiBeanStorage';
import { UIBrewHelper } from '../services/uiBrewHelper';
import { UIBrewStorage } from '../services/uiBrewStorage';
import { UIFileHelper } from '../services/uiFileHelper';
import { UIHealthKit } from '../services/uiHealthKit';
import { UIImage } from '../services/uiImage';
import { UIMillStorage } from '../services/uiMillStorage';
import { UIPreparationHelper } from '../services/uiPreparationHelper';
import { UIPreparationStorage } from '../services/uiPreparationStorage';
import { UISettingsStorage } from '../services/uiSettingsStorage';
import { UIToast } from '../services/uiToast';
import { VisualizerService } from '../services/visualizerService/visualizer-service.service';
import { BrewActionRunner } from '../stores/brews/brew-action-runner';
import { jsonCopy } from '../stores/core/read-only';
import { FakeDisk } from './fake-disk';
import { MemoryDatabase } from './memory-database';

const nothing = () => undefined;
const done = () => Promise.resolve();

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

/** What the forms ask for, but nothing a save looks at. */
const WITHOUT_A_PART: readonly Provider[] = [
  { provide: HttpClient, useValue: {} },
  { provide: AlertController, useValue: {} },
  { provide: HapticService, useValue: { vibrate: nothing } },
  { provide: TextToSpeechService, useValue: { speak: nothing } },
  { provide: ThemeService, useValue: { dark: signal(false) } },
  { provide: Announcer, useValue: { announce: nothing } },
  {
    provide: UIImage,
    useValue: { deleteRemovedPhotos: done, deleteAddedPhotos: done },
  },
  {
    provide: Platform,
    useValue: {
      is: (name: string) => name === 'capacitor',
      platforms: () => ['capacitor'],
      pause: EMPTY,
      resume: EMPTY,
    },
  },
  {
    provide: CoffeeBluetoothDevicesService,
    useValue: {
      attachOnEvent: () => EMPTY,
      getScale: nothing,
      getPressureDevice: nothing,
      getTemperatureDevice: nothing,
      getRefractometerDevice: nothing,
      scaleTarget: () => '',
      connectScale: () => Promise.resolve('connected'),
    },
  },
];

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
  public readonly db = new MemoryDatabase();
  public readonly disk = new FakeDisk();
  /** Changed before `start()`. */
  public readonly settings = new Settings();
  public readonly preparation = new Preparation();
  /** When the caffeine was taken, for each entry of `caffeine`. */
  public readonly caffeineAt: Date[] = [];
  /** The note as Visualizer got it, for each entry of `visualizer`. */
  public readonly uploadedNotes: string[] = [];
  /** The shot each entry of `visualizer` replaces there, '' for a new one. */
  public readonly replacedShots: string[] = [];
  private readonly told: Omit<FollowUps, 'opened'> = {
    machine: [],
    visualizer: [],
    caffeine: [],
    roaster: [],
    asked: [],
    statistics: [],
    toasts: [],
    messages: [],
  };
  private readonly closed: string[] = [];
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
    runFramesAtOnce();
    BrewInstanceHelper.setEntryAmountBackToZero();
    TestBed.configureTestingModule({ providers: this.providers() });
    this.store();
    await this.read(UISettingsStorage);
    await TestBed.inject(UISettingsStorage).storageReady();
    await this.read(UIBeanStorage);
    await this.read(UIPreparationStorage);
    await this.read(UIMillStorage);
    await this.read(UIBrewStorage);
    (UIAlert.getInstance as jasmine.Spy).and.returnValue(
      TestBed.inject(UIAlert),
    );
    this.listen();
  }

  public followUps(): FollowUps {
    return {
      ...this.told,
      statistics: [...new Set(this.told.statistics)],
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
    this.fixture = fixture;
    if (way === 'repeat') {
      fixture.componentInstance.brew_template = this.lastBrew();
    }
    await loaded(fixture.componentInstance);
  }

  /** The form of the brew "last". */
  public async openEdit(): Promise<void> {
    const fixture = TestBed.createComponent(BrewEditComponent);
    this.fixture = fixture;
    fixture.componentInstance.brew = this.lastBrew();
    await loaded(fixture.componentInstance);
  }

  /** Puts a graph into the open form, as a connected scale does. */
  public record(flow = recordedFlow()): void {
    const { brewBrewing } = this.fixture.componentInstance;
    brewBrewing.brewBrewingGraphEl.flow_profile_raw = flow;
  }

  /** The time in the field "Creation Date", ISO. */
  public async shownTime(): Promise<string> {
    await this.fixture.whenStable();
    return this.fixture.debugElement
      .queryAll(By.directive(TransformDateDirective))
      .map((field) => field.injector.get(TransformDateDirective))
      .find(({ transformDate }) => transformDate !== 'timer').data;
  }

  /** The user taps "Save"; resolves once all that follows is done. */
  public async save(): Promise<void> {
    const form = this.fixture.componentInstance;
    await (form instanceof BrewAddComponent
      ? form.finish()
      : form.updateBrew());
    await whatNobodyWaitsFor();
  }

  /** The user taps "Save" in the bar below a new brew, twice in a row. */
  public async saveInBarTwice(): Promise<void> {
    const bar = this.fixture.debugElement.query(By.directive(BrewBarComponent))
      .componentInstance as BrewBarComponent;
    bar.pressed.emit('save');
    bar.pressed.emit('save');
    await until(() => this.formClosed());
    await whatNobodyWaitsFor();
  }

  /** The user taps "Start timer". */
  public async startTimer(): Promise<void> {
    const { brewBrewing } = this.fixture.componentInstance;
    brewBrewing.barPressed('start');
    await until(() => brewBrewing.timer.isTimerRunning());
  }

  /** The timer runs and stops, and nobody ends the countdown after it. */
  public async brewUntilItSavesItself(): Promise<void> {
    await this.startTimer();
    this.fixture.componentInstance.brewBrewing.barPressed('finish');
    await until(() => this.formClosed() || this.told.messages.length > 0);
    await whatNobodyWaitsFor();
  }

  /** "Quick repeat" in the menu of the brew "last". */
  public async quickRepeat(): Promise<void> {
    await TestBed.inject(BrewActionRunner).run(
      BREW_ACTION.FAST_REPEAT,
      this.lastBrew(),
    );
    await whatNobodyWaitsFor();
  }

  public formClosed(): boolean {
    return [BrewAddComponent, BrewEditComponent].some((form) =>
      this.closed.includes(form.COMPONENT_ID),
    );
  }

  /** Connects a Xenia, before `start()`; `log` answers when its log is read. */
  public connectXenia(log: () => Promise<Response>): void {
    this.preparation.connectedPreparationDevice = {
      type: PreparationDeviceType.XENIA,
      url: 'http://xenia',
      customParams: { apiVersion: 'V2', saveLogfilesFromMachine: true },
    } as Preparation['connectedPreparationDevice'];
    const answers: Record<string, () => Promise<Response>> = {
      '/overview': () => Promise.resolve(Response.json({ MA_STATUS: 1 })),
      '/scripts/list': () =>
        Promise.resolve(Response.json({ index_list: [], title_list: [] })),
      '/log/messages': log,
    };
    // The requests to a machine go through fetch on the web.
    spyOn(window, 'fetch').and.callFake((input) => {
      const url = input instanceof Request ? input.url : String(input);
      const path = Object.keys(answers).find((end) => url.endsWith(end));
      return path === undefined
        ? Promise.reject(new Error(`no answer at ${url}`))
        : answers[path]();
    });
  }

  private lastBrew(): Brew {
    return TestBed.inject(UIBrewStorage).getEntryByUUID('last');
  }

  private store(): void {
    const collections: Record<string, readonly object[]> = {
      SETTINGS: [this.settings],
      PREPARATION: [this.preparation],
      MILL: [entry(new Mill(), 'mill', { name: 'Mill' })],
      BEANS: [
        entry(new Bean(), 'kenya', {
          name: 'Kenya',
          roaster: 'Roaster',
          weight: 20,
          qr_code: 'scanned',
        }),
        entry(new Bean(), 'brazil', { name: 'Brazil', weight: 250 }),
      ],
      BREWS: [
        entry(new Brew(), 'last', {
          bean: 'kenya',
          method_of_preparation: 'lever',
          mill: 'mill',
          grind_weight: 18,
          note: 'Sweet',
          bean_parts: [
            { bean: 'kenya', grind_weight: 9 },
            { bean: 'brazil', grind_weight: 9 },
          ],
        }),
      ],
    };
    for (const [key, entries] of Object.entries(collections)) {
      this.db.values.set(key, jsonCopy(entries));
    }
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

  /** The brews find most storages through their static instance. */
  private async read<T extends StorageClass>(
    token: Type<T> & { getInstance?: () => T | undefined },
  ): Promise<void> {
    const storage = TestBed.inject<T>(token);
    if (token.getInstance) {
      spyOn(token, 'getInstance').and.returnValue(storage);
    }
    await storage.initializeStorage();
  }

  private providers(): (Provider | EnvironmentProviders)[] {
    return [
      ...this.db.providers(),
      provideZonelessChangeDetection(),
      provideTranslateService(),
      ...WITHOUT_A_PART,
      { provide: UIFileHelper, useValue: this.disk },
      ...this.outside(),
      ...this.user(),
    ];
  }

  /** What the app reaches outside itself. */
  private outside(): Provider[] {
    const { visualizer, caffeine, roaster, statistics } = this.told;
    return [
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

  /** What the user sees besides the form. */
  private user(): Provider[] {
    const { toasts, messages } = this.told;
    const message = (key: string) => {
      messages.push(key);
      return Promise.resolve();
    };
    return [
      {
        provide: ModalController,
        useValue: {
          dismiss: (_data: unknown, _role: unknown, id: string) => {
            this.closed.push(id);
            return Promise.resolve(true);
          },
        },
      },
      {
        provide: UIToast,
        useValue: {
          showInfoToast: (key: string) => {
            toasts.push(key);
            return Promise.resolve();
          },
          showAutomaticSaveTimer: () => Promise.resolve('timeout'),
        },
      },
      {
        provide: UIAlert,
        useValue: {
          showLoadingMessage: done,
          showLoadingSpinner: done,
          setLoadingSpinnerMessage: done,
          hideLoadingSpinner: done,
          isLoadingSpinnerShown: () => false,
          showMessage: message,
          showMessageWithDetails: message,
        },
      },
    ];
  }
}

/** Frames at once: the form builds itself over several of them. */
function runFramesAtOnce(): void {
  spyOn(window, 'requestAnimationFrame').and.callFake((frame) =>
    window.setTimeout(() => frame(performance.now())),
  );
  spyOn(window, 'cancelAnimationFrame').and.callFake((id) =>
    window.clearTimeout(id),
  );
}

function entry<T extends { config: { uuid: string } }>(
  model: T,
  uuid: string,
  fields: Partial<T>,
): T {
  Object.assign(model, fields);
  model.config.uuid = uuid;
  return model;
}

/** Resolves once the form has filled itself in. */
function loaded(form: BrewAddComponent | BrewEditComponent): Promise<void> {
  return new Promise((resolve) => {
    const note: () => void = form.brewLoaded.bind(form);
    form.brewLoaded = () => {
      note();
      resolve();
    };
  });
}

function whatNobodyWaitsFor(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve));
}

async function until(reached: () => boolean): Promise<void> {
  for (let tries = 0; !reached(); tries++) {
    if (tries === 400) {
      throw new Error('Waited in vain');
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
