import { HttpClient } from '@angular/common/http';
import {
  EnvironmentProviders,
  Provider,
  provideZonelessChangeDetection,
  signal,
  Type,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { EMPTY } from 'rxjs';

import { BrewAddComponent } from '../app/brew/brew-add/brew-add.component';
import en from '../assets/i18n/en.json';
import { Bean } from '../classes/bean/bean';
import { Brew, BrewInstanceHelper } from '../classes/brew/brew';
import { Mill } from '../classes/mill/mill';
import { Preparation } from '../classes/preparation/preparation';
import { Settings } from '../classes/settings/settings';
import { StorageClass } from '../classes/storageClass';
import { Vessel } from '../classes/vessel/vessel';
import { Water } from '../classes/water/water';
import { IBrew } from '../interfaces/brew/iBrew';
import { Announcer } from '../services/a11y/announcer.service';
import { BrewTrackingService } from '../services/brewTracking/brew-tracking.service';
import { CoffeeBluetoothDevicesService } from '../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { HapticService } from '../services/hapticService/haptic.service';
import { TextToSpeechService } from '../services/textToSpeech/text-to-speech.service';
import { ThemeService } from '../services/theme/theme.service';
import { UIAlert } from '../services/uiAlert';
import { UIAnalytics } from '../services/uiAnalytics';
import { UIBeanStorage } from '../services/uiBeanStorage';
import { UIBrewStorage } from '../services/uiBrewStorage';
import { UIFileHelper } from '../services/uiFileHelper';
import { UIHealthKit } from '../services/uiHealthKit';
import { UIImage } from '../services/uiImage';
import { UIMillStorage } from '../services/uiMillStorage';
import { UIPreparationStorage } from '../services/uiPreparationStorage';
import { UISettingsStorage } from '../services/uiSettingsStorage';
import { UIToast } from '../services/uiToast';
import { UIVesselStorage } from '../services/uiVesselStorage';
import { UIWaterStorage } from '../services/uiWaterStorage';
import { VisualizerService } from '../services/visualizerService/visualizer-service.service';
import { jsonCopy } from '../stores/core/read-only';
import { MemoryDatabase } from './memory-database';

const nothing = () => undefined;
const done = () => Promise.resolve();

/** What is stored when the form opens. */
export interface StoredForBrewing {
  readonly settings: Settings;
  readonly beans: readonly Bean[];
  readonly preparations: readonly Preparation[];
  readonly mills: readonly Mill[];
  readonly brews?: readonly Brew[];
  readonly waters?: readonly Water[];
  readonly vessels?: readonly Vessel[];
}

/** What the user tapped to get to the form, by its uuid; else "New brew". */
export interface WayIn {
  /** "Repeat" at this brew. */
  readonly repeat?: string;
  /** "Brew" at this preparation. */
  readonly preparation?: string;
  /** "Brew" at this bean. */
  readonly bean?: string;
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

/** What the form asks for, but nothing a test of its values looks at. */
const WITHOUT_A_PART: readonly Provider[] = [
  { provide: HttpClient, useValue: {} },
  { provide: ModalController, useValue: {} },
  { provide: AlertController, useValue: {} },
  { provide: HapticService, useValue: { vibrate: nothing } },
  { provide: TextToSpeechService, useValue: {} },
  { provide: ThemeService, useValue: { dark: signal(false) } },
  { provide: Announcer, useValue: { announce: nothing } },
  {
    provide: UIAnalytics,
    useValue: { trackEvent: nothing, trackBulkEvents: nothing },
  },
  { provide: BrewTrackingService, useValue: {} },
  { provide: UIFileHelper, useValue: {} },
  { provide: UIHealthKit, useValue: {} },
  { provide: UIImage, useValue: {} },
  { provide: UIToast, useValue: { showInfoToast: nothing } },
  { provide: VisualizerService, useValue: {} },
  {
    provide: UIAlert,
    useValue: {
      showLoadingSpinner: done,
      setLoadingSpinnerMessage: done,
      hideLoadingSpinner: done,
      showMessage: done,
    },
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
 * Opens the form of a new brew on stored data, as the app does, with no device
 * connected, and hands out the brew it filled in. A test names what is stored
 * and how the user came to the form; which components fill it in is known only
 * here.
 */
export class BrewFormHarness {
  private readonly db = new MemoryDatabase();
  private fixture: ComponentFixture<BrewAddComponent> | undefined;

  /** Stores `data` and reads it, as the app does at its start. */
  public async store(data: StoredForBrewing): Promise<void> {
    runFramesAtOnce();
    BrewInstanceHelper.setEntryAmountBackToZero();
    TestBed.configureTestingModule({ providers: this.providers() });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    const collections: [string, readonly object[]][] = [
      ['SETTINGS', [data.settings]],
      ['BEANS', data.beans],
      ['PREPARATION', data.preparations],
      ['MILL', data.mills],
      ['BREWS', data.brews ?? []],
      ['WATER', data.waters ?? []],
      ['VESSEL', data.vessels ?? []],
    ];
    for (const [key, entries] of collections) {
      this.db.values.set(key, jsonCopy(entries));
    }
    await this.read(UISettingsStorage);
    await TestBed.inject(UISettingsStorage).storageReady();
    await this.read(UIBeanStorage);
    await this.read(UIPreparationStorage);
    await this.read(UIMillStorage);
    await this.read(UIWaterStorage);
    await this.read(UIVesselStorage);
    await this.read(UIBrewStorage);
  }

  /** The brew once the form has filled itself in. */
  public async open(way: WayIn = {}): Promise<Readonly<IBrew>> {
    const filled = new Promise<void>((resolve) =>
      spyOn(BrewAddComponent.prototype, 'brewLoaded').and.callFake(() =>
        resolve(),
      ),
    );
    this.fixture = TestBed.createComponent(BrewAddComponent);
    const page = this.fixture.componentInstance;
    page.brew_template = entryOf<Brew>(UIBrewStorage, way.repeat);
    page.loadSpecificLastPreparation = entryOf<Preparation>(
      UIPreparationStorage,
      way.preparation,
    );
    page.bean_preset = entryOf<Bean>(UIBeanStorage, way.bean);
    await filled;
    return page.data;
  }

  public get element(): HTMLElement {
    return this.fixture.nativeElement as HTMLElement;
  }

  /** The field with this label in which something stored is chosen. */
  public choice(label: string): HTMLIonSelectElement {
    return [...this.element.querySelectorAll('ion-select')].find(
      (select) => select.label === label,
    );
  }

  /** The user chooses the entry with this uuid in the field with this label. */
  public async choose(label: string, uuid: string): Promise<void> {
    const select = this.choice(label);
    select.value = uuid;
    select.dispatchEvent(new CustomEvent('ionChange', { bubbles: true }));
    // Another preparation connects its machine a moment later.
    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  /** The user leaves the form. */
  public leave(): void {
    this.fixture?.destroy();
    this.fixture = undefined;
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
    ];
  }
}

/** The entry with this uuid as the lists of the app hand it to the form. */
function entryOf<T extends { config: { uuid: string } }>(
  token: Type<StorageClass>,
  uuid: string | undefined,
): T | undefined {
  return uuid === undefined
    ? undefined
    : (TestBed.inject(token).getAllEntries() as T[]).find(
        (stored) => stored.config.uuid === uuid,
      );
}
