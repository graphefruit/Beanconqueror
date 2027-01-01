import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';

import {
  AlertController,
  ModalController,
  NavController,
  Platform,
} from '@ionic/angular';
import { defineCustomElement as defineCheckbox } from '@ionic/core/components/ion-checkbox.js';
import { defineCustomElement as defineToggle } from '@ionic/core/components/ion-toggle.js';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { NEVER, of } from 'rxjs';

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
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { BackupCommands } from '../../../stores/settings/backup-commands';
import { FakeHealthPort } from '../../../test-utils/fake-health-port';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { InfoHelpComponent } from '../../info/info-help.component';
import { DataBackupComponent } from '../../profile/data/data-backup.component';
import { DevicesOverviewComponent } from '../../profile/devices/devices-overview.component';
import { SettingsGeneralComponent } from '../sections/settings-general.component';
import { SettingsGroupPage } from '../settings-group.page';

/** A settings group page with its sections, as rendered. */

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

describe('SettingsGroupPage rendered', () => {
  let db: MemoryDatabase;
  let fixture: ComponentFixture<SettingsGroupPage>;
  let group = 'allgemein';
  let focus: string | null = null;

  beforeAll(() => {
    defineCheckbox();
    defineToggle();
  });

  beforeEach(async () => {
    db = new MemoryDatabase();
    db.values.set('SETTINGS', [JSON.parse(JSON.stringify(new Settings()))]);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        ...db
          .providers()
          .filter(
            (provider) =>
              (provider as { provide?: unknown }).provide !== TranslateService,
          ),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useFactory: () => {
            const params = convertToParamMap({ group });
            const query = convertToParamMap(focus === null ? {} : { focus });
            return {
              paramMap: of(params),
              queryParamMap: of(query),
              snapshot: { paramMap: params, queryParamMap: query },
            };
          },
        },
        ...STORAGES.map((token) => ({
          provide: token,
          useValue: { getAllEntries: () => [], attachOnEvent: () => NEVER },
        })),
        ...UNUSED.map((token) => ({ provide: token, useValue: anything() })),
        { provide: Platform, useValue: { is: () => false, resume: NEVER } },
        { provide: UIAlert, useValue: anything() },
        { provide: CurrencyService, useValue: { getCurrencies: () => ({}) } },
        UIHealthKit,
        { provide: HEALTH_PORT, useFactory: () => new FakeHealthPort() },
        { provide: TextToSpeechService, useValue: { available: true } },
        {
          provide: PreparationCommands,
          useValue: { recordField: () => Promise.resolve(true) },
        },
        { provide: PreparationStore, useValue: { entries: signal([]) } },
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
    fixture = TestBed.createComponent(SettingsGroupPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    await until(() =>
      [...page.querySelectorAll('ion-checkbox, ion-toggle')].every((each) =>
        each.hasAttribute('role'),
      ),
    );
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return page;
  }

  /** The titles of the settings sections; Data shows its backup above them. */
  function sectionTitles(page: HTMLElement): string[] {
    return [...page.querySelectorAll('.bq-section-title')]
      .filter((each) => !each.closest('app-data-backup'))
      .map((each) => each.textContent.trim());
  }

  const GROUPS: Record<string, string[]> = {
    bruehen: [
      'SETTINGS_SECTION.TIMER',
      'SETTINGS_SECTION.CARD_FIELDS',
      'SETTINGS_SECTION.RATING',
    ],
    bohnen: [
      'SETTINGS_SECTION.STOCK',
      'SETTINGS_SECTION.RATING',
      'SETTINGS_SECTION.FIELDS',
    ],
    daten: ['SETTINGS_SECTION.STORAGE'],
    allgemein: [
      'SETTINGS_SECTION.YOU_PERSONAL_DETAILS',
      'SETTINGS_SECTION.LANGUAGE',
      'SETTINGS_SECTION.START_SCREEN',
      'SETTINGS_SECTION.APP_SECTIONS',
      'PAGE_SETTINGS_MANAGE_ARCHIVE',
      'PAGE_SETTINGS_MANAGE_STATISTICS',
    ],
    darstellung: [
      'SETTINGS_SECTION.APPEARANCE',
      'SETTINGS_SECTION.SCREEN_READER',
      'PAGE_SETTINGS_TEXT_TO_SPEECH_SECTION',
      'PAGE_SETTINGS_HAPTIC_FEEDBACK_SECTION',
    ],
    datenschutz: [
      'SETTINGS_SECTION.LEAVES_DEVICE',
      'PAGE_SETTINGS_VISUALIZER_SECTION',
      'AI_PROVIDER_SETTINGS_TITLE',
      'SETTINGS_SECTION.STAYS_ON_DEVICE',
    ],
  };

  for (const [name, titles] of Object.entries(GROUPS)) {
    it(`shows the sections of the group ${name} by moment`, async () => {
      group = name;
      const page = await render();
      expect(sectionTitles(page)).toEqual(titles.map(t));
    });
  }

  for (const [name, component] of [
    ['info', InfoHelpComponent],
    ['daten', DataBackupComponent],
    ['geraete', DevicesOverviewComponent],
  ] as const) {
    it(`shows the group ${name} with its own component`, async () => {
      group = name;
      await render();
      expect(
        fixture.debugElement.query(By.directive(component)),
      ).not.toBeNull();
    });
  }

  it('titles the page with the group', async () => {
    group = 'datenschutz';
    const page = await render();
    expect(page.querySelector('h1')?.textContent).toBe(
      t('SETTINGS_GROUP.PRIVACY'),
    );
    expect(page.querySelector('app-list-head')).toBeNull();
  });

  it('gives the devices the head of a page with Back to the profile', async () => {
    group = 'geraete';
    const page = await render();
    const headings = page.querySelectorAll('h1, [role="heading"]');
    expect(headings.length).toBe(1);
    expect(headings[0].closest('app-bar-title')).toBeNull();
    expect(headings[0].closest('.titles')).not.toBeNull();
    expect(headings[0].textContent.trim()).toBe(t('SETTINGS_GROUP.DEVICES'));
    const back = page.querySelector('ion-back-button');
    // Ionic hands the name on to the button in its shadow root.
    expect(
      back?.shadowRoot?.querySelector('button')?.getAttribute('aria-label'),
    ).toBe('Back to Profile');
  });

  it('shows each setting once: the section switches only in General', async () => {
    group = 'allgemein';
    const page = await render();
    expect(
      [...page.querySelectorAll('app-choice-row .label')].map((each) =>
        each.textContent.trim(),
      ),
    ).toContain(t('PAGE_SETTINGS_LANGUAGE'));
    expect(page.querySelectorAll('ion-toggle[id^="sections."]').length).toBe(3);
  });

  it('puts focus on the control a search hit leads to, once the page is in', async () => {
    group = 'bruehen';
    focus = 'brew.wakeLock';
    const page = await render();
    const control = page.querySelector('[id="brew.wakeLock"]');
    expect(control).not.toBeNull();

    await fixture.componentInstance.ionViewDidEnter();
    expect(control.contains(document.activeElement)).toBeTrue();
    expect(control.closest('ion-item')?.classList).toContain('bq-jump-target');

    // Back on the page focus stays where the user left it.
    (document.activeElement as HTMLElement).blur();
    await fixture.componentInstance.ionViewDidEnter();
    expect(control.contains(document.activeElement)).toBeFalse();
  });

  afterEach(() => {
    group = 'allgemein';
    focus = null;
    // The jump scrolls the test page; later specs measure the viewport.
    document.scrollingElement?.scrollTo(0, 0);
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

      expect(
        (
          page as unknown as { scroll: { scrolling(): boolean } }
        ).scroll.scrolling(),
      ).toBeTrue();
    });
  });
});
