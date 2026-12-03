import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import {
  AlertController,
  ModalController,
  NavController,
  Platform,
} from '@ionic/angular';
import { defineCustomElement as defineCheckbox } from '@ionic/core/components/ion-checkbox.js';

import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NEVER } from 'rxjs';

import en from '../../../assets/i18n/en.json';
import { Settings } from '../../../classes/settings/settings';
import { BrewReferencesService } from '../../../services/brewReferences/brew-references.service';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { CurrencyService } from '../../../services/currencyService/currency.service';
import { HEALTH_PORT } from '../../../services/ports/health-port';
import { EventQueueService } from '../../../services/queueService/queue-service.service';
import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import { ThemeService } from '../../../services/theme/theme.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBaristamodeBrewStorage } from '../../../services/uiBaristamodeBrewStorage';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIExcel } from '../../../services/uiExcel';
import { UIExportImportHelper } from '../../../services/uiExportImportHelper';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIGraphStorage } from '../../../services/uiGraphStorage.service';
import { UIGreenBeanStorage } from '../../../services/uiGreenBeanStorage';
import { UIHealthKit } from '../../../services/uiHealthKit';
import { UIHelper } from '../../../services/uiHelper';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UIRoastingMachineStorage } from '../../../services/uiRoastingMachineStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { UIUpdate } from '../../../services/uiUpdate';
import { UiVersionStorage } from '../../../services/uiVersionStorage';
import { UIWaterStorage } from '../../../services/uiWaterStorage';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import { BackupCommands } from '../../../stores/settings/backup-commands';
import { accessibleName } from '../../../test-utils';
import { FakeHealthPort } from '../../../test-utils/fake-health-port';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { SettingsGeneralComponent } from '../sections/settings-general.component';
import { SettingsScaleComponent } from '../sections/settings-scale.component';
import { SettingsPage } from '../settings.page';

/** The rendered settings page with its sections. */

/** Answers every call and property with itself, for the services the shown controls do not use. */
function anything(): unknown {
  const stub: unknown = new Proxy(() => stub, {
    get: (_target, key) => (key === 'then' ? undefined : stub),
  });
  return stub;
}

const STORAGES = [
  UIPreparationStorage,
  UIBeanStorage,
  UIBrewStorage,
  UIBaristamodeBrewStorage,
  UIGraphStorage,
  UIMillStorage,
  UIRoastingMachineStorage,
  UIGreenBeanStorage,
  UIWaterStorage,
];

const UNUSED = [
  AlertController,
  ModalController,
  NavController,
  UIAnalytics,
  UIUpdate,
  BrewReferencesService,
  UiVersionStorage,
  UIExcel,
  CoffeeBluetoothDevicesService,
  UIToast,
  EventQueueService,
  UIFileHelper,
  UIExportImportHelper,
  VisualizerService,
  ThemeService,
  UIHelper,
];

/** Ionic renders its controls asynchronously. */
async function until(condition: () => boolean): Promise<void> {
  for (let frame = 0; frame < 120 && !condition(); frame++) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

/**
 * The name a screen reader reads: Ionic's aria-labelledby points into its
 * shadow root and is not followed, so aria-label or else the slotted text.
 */
function nameOf(element: Element): string {
  return element.getAttribute('aria-label') ?? accessibleName(element);
}

describe('SettingsPage rendered', () => {
  let db: MemoryDatabase;
  let fixture: ComponentFixture<SettingsPage>;

  beforeAll(() => {
    defineCheckbox();
  });

  beforeEach(async () => {
    db = new MemoryDatabase();
    db.values.set('SETTINGS', [JSON.parse(JSON.stringify(new Settings()))]);
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        ...db
          .providers()
          .filter(
            (provider) =>
              (provider as { provide?: unknown }).provide !== TranslateService,
          ),
        provideRouter([]),
        ...STORAGES.map((token) => ({
          provide: token,
          useValue: { getAllEntries: () => [], attachOnEvent: () => NEVER },
        })),
        ...UNUSED.map((token) => ({ provide: token, useValue: anything() })),
        { provide: Platform, useValue: { is: () => false } },
        { provide: UIAlert, useValue: anything() },
        { provide: CurrencyService, useValue: { getCurrencies: () => ({}) } },
        UIHealthKit,
        { provide: HEALTH_PORT, useFactory: () => new FakeHealthPort() },
        { provide: TextToSpeechService, useValue: { available: true } },
        {
          provide: BackupCommands,
          useValue: { lastAutomaticBackup: () => Promise.resolve(undefined) },
        },
      ],
    });
    const storage = TestBed.inject(UISettingsStorage);
    await storage.initializeStorage();
    await storage.storageReady();
  });

  function t(key: string): string {
    return TestBed.inject(TranslateService).instant(key) as string;
  }

  async function render(): Promise<HTMLElement> {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    fixture = TestBed.createComponent(SettingsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    await until(() =>
      [...page.querySelectorAll('ion-checkbox')].every(
        (each) => each.getAttribute('role') === 'checkbox',
      ),
    );
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return page;
  }

  it('shows the data and then the sections of the general tab in order', async () => {
    const page = await render();

    expect(
      [...page.querySelectorAll('ion-card-title')].map((each) =>
        each.textContent.trim(),
      ),
    ).toEqual(
      [
        'PAGE_SETTINGS_GENERAL',
        'PAGE_SETTINGS_MANAGE_FEATURES',
        'PAGE_SETTINGS_MANAGE_ARCHIVE',
        'PAGE_SETTINGS_MANAGE_STATISTICS',
        'PAGE_SETTINGS_VISUALIZER_SECTION',
        'PAGE_SETTINGS_BREW_BY_WEIGHT_WEBHOOK_SECTION',
        'PAGE_SETTINGS_TEXT_TO_SPEECH_SECTION',
        'PAGE_SETTINGS_HAPTIC_FEEDBACK_SECTION',
        'AI_PROVIDER_SETTINGS_TITLE',
      ].map(t),
    );
  });

  it('no longer repeats the switches of the sections', async () => {
    const page = await render();

    expect(
      [...page.querySelectorAll('ion-select [slot="label"]')].map(nameOf),
    ).toContain(t('PAGE_SETTINGS_LANGUAGE'));
    expect(accessibleName(page)).not.toContain(
      t('PAGE_SETTINGS_MANAGE_SECTIONS'),
    );
    expect(
      [...page.querySelectorAll('ion-checkbox')]
        .map(nameOf)
        .filter((name) => /^Activate .* section$/.test(name)),
    ).toEqual([]);
  });

  it('shows the sections of the tab chosen', async () => {
    const page = await render();

    fixture.componentInstance.settings_segment.set('bluetoothscale');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(
      [...page.querySelectorAll('ion-card-title')].map((each) =>
        each.textContent.trim(),
      ),
    ).toContain(t('GRAPH_COLORS'));
    expect(
      fixture.debugElement.query(By.directive(SettingsScaleComponent)),
    ).not.toBeNull();
    expect(
      fixture.debugElement.query(By.directive(SettingsGeneralComponent)),
    ).toBeNull();
  });

  describe('while scrolling', () => {
    function sectionScrolling(): boolean {
      fixture.detectChanges();
      return (
        fixture.debugElement.query(By.directive(SettingsGeneralComponent))
          .componentInstance as SettingsGeneralComponent
      ).scrolling();
    }

    function scroll(event: 'ionScrollStart' | 'ionScrollEnd'): void {
      fixture.debugElement
        .query(By.css('ion-content'))
        .triggerEventHandler(event, new CustomEvent(event));
    }

    beforeEach(async () => {
      await render();
      jasmine.clock().install();
    });

    afterEach(() => {
      jasmine.clock().uninstall();
    });

    it('keeps the sliders still until a second after the scrolling', () => {
      scroll('ionScrollStart');
      expect(sectionScrolling()).toBeTrue();

      scroll('ionScrollEnd');
      jasmine.clock().tick(999);
      expect(sectionScrolling()).toBeTrue();

      jasmine.clock().tick(1);
      expect(sectionScrolling()).toBeFalse();
    });

    it('stays still when scrolling starts again within that second', () => {
      scroll('ionScrollStart');
      scroll('ionScrollEnd');
      jasmine.clock().tick(500);
      scroll('ionScrollStart');
      jasmine.clock().tick(1000);

      expect(sectionScrolling()).toBeTrue();
    });

    it('stops waiting once the page has closed', () => {
      const page = fixture.componentInstance;
      scroll('ionScrollStart');
      scroll('ionScrollEnd');
      fixture.destroy();
      jasmine.clock().tick(1000);

      expect(page.isScrolling()).toBeTrue();
    });
  });
});
