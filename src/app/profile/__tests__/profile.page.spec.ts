import { Component, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { Platform } from '@ionic/angular';
import { defineCustomElement as defineIcon } from 'ionicons/components/ion-icon.js';

import {
  provideTranslateService,
  TranslateLoader,
  TranslateService,
} from '@ngx-translate/core';
import { NEVER, of } from 'rxjs';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { refreshTextScale } from '../../../classes/angular/text-scale';
import { BluetoothTypes, ScaleType } from '../../../classes/devices/types';
import { Mill } from '../../../classes/mill/mill';
import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { Water } from '../../../classes/water/water';
import LINK_TRACKING from '../../../data/tracking/linkTracking';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { environment } from '../../../environments/environment';
import { IMill } from '../../../interfaces/mill/iMill';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { IWater } from '../../../interfaces/water/iWater';
import { Announcer } from '../../../services/a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { ShareService } from '../../../services/shareService/share-service.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIHealthKit } from '../../../services/uiHealthKit';
import { UIHelper } from '../../../services/uiHelper';
import { DeepReadonly } from '../../../stores/core/read-only';
import { DeviceState } from '../../../stores/devices/device-state';
import { GreenBeanStore } from '../../../stores/green-beans/green-bean.store';
import { MillStore } from '../../../stores/mills/mill.store';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { RoastingMachineStore } from '../../../stores/roasting-machines/roasting-machine.store';
import { BackupCommands } from '../../../stores/settings/backup-commands';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsGroup } from '../../../stores/settings/settings-registry';
import {
  translated,
  Translations,
} from '../../../stores/settings/settings-search';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import { WaterStore } from '../../../stores/waters/water.store';
import { accessibleName } from '../../../test-utils';
import { runFramesAtOnce } from '../../../test-utils/frames-at-once';
import { until } from '../../../test-utils/settings-section-harness';
import { AppComponent } from '../../app.component';
import { LogContentComponent } from '../../info/log/log-content.component';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { SettingsGroupComponent } from '../../settings/group/settings-group.component';
import { DeviceContentComponent } from '../devices/device-content.component';
import { DevicePage } from '../devices/devices';
import { ProfilePane } from '../profile-pane';
import { ProfilePage } from '../profile.page';

/** The group beside the hub; its sections have tests of their own. */
@Component({
  selector: 'app-settings-group',
  template: '<button type="button" data-pane-page="waage">Scale</button>',
})
class GroupStub {
  public readonly group = input.required<SettingsGroup>();
  public readonly scrolling = input(false);
}

/** A device page beside the hub, with a section title as on its own page. */
@Component({
  selector: 'app-device-content',
  imports: [SectionTitleComponent],
  template:
    '<app-section-title>Connection</app-section-title><span id="scale.tareOnOpen" tabindex="0"></span>' +
    '<button type="button" data-pane-page="live-graph">Live graph</button>',
})
class DeviceContentStub {
  public readonly page = input.required<DevicePage>();
  public readonly scrolling = input(false);
}

/** The logs beside the hub. */
@Component({
  selector: 'app-log-content',
  template: '<h2>Record logs for</h2>',
})
class LogContentStub {}

function archived<T extends { finished: boolean }>(entry: T): T {
  entry.finished = true;
  return entry;
}

/** A store hands out plain copies, never the objects legacy code holds. */
function plain<T>(value: T): DeepReadonly<T> {
  return JSON.parse(JSON.stringify(value)) as DeepReadonly<T>;
}

function times<T>(count: number, create: () => T): T[] {
  return Array.from({ length: count }, create);
}

/** The hub's entries in their groups, so header and footer are left out. */
function entries(page: HTMLElement): HTMLElement[] {
  return [...page.querySelectorAll<HTMLElement>('ion-list ion-item')];
}

/** Names of the entries of a fresh install, title then state or description. */
const ENTRY_NAMES = [
  'Preparations None added yet',
  'Fields What a brew and a bean record',
  'Grinders None added yet',
  'Statistics Your brews and beans in numbers',
  'Calculations Brew ratio, water hardness',
];

/** The settings groups, everyday ones first. */
const GROUP_NAMES = [
  'Devices',
  'Brewing',
  'Beans',
  'Data & backup',
  'General',
  'Appearance & accessibility',
  'Privacy & connections',
  'Info & help',
];

describe('ProfilePage', () => {
  let settings: Settings;
  let preparations: Preparation[];
  let mills: Mill[];
  let waters: Water[];
  let trackEvent: jasmine.Spy;
  let openExternalWebpage: jasmine.Spy;
  let announce: jasmine.Spy;
  let getTranslation: jasmine.Spy;
  const split = signal(false);
  let backupAt: number | undefined;
  const speech = { available: false };
  const stored = {
    settings: signal(plain<ISettings>(new Settings())),
    preparations: signal<readonly DeepReadonly<IPreparation>[]>([]),
    mills: signal<readonly DeepReadonly<IMill>[]>([]),
    waters: signal<readonly DeepReadonly<IWater>[]>([]),
    vessels: signal<readonly { finished: boolean }[]>([]),
    greenBeans: signal<readonly { finished: boolean }[]>([]),
    roastingMachines: signal<readonly { finished: boolean }[]>([]),
  };

  /** What the stores hold after the entries above were saved. */
  function saved(): void {
    stored.settings.set(plain<ISettings>(settings));
    stored.preparations.set(plain<IPreparation[]>(preparations));
    stored.mills.set(plain<IMill[]>(mills));
    stored.waters.set(plain<IWater[]>(waters));
  }

  beforeEach(() => {
    runFramesAtOnce();
    settings = new Settings();
    preparations = [];
    mills = [];
    waters = [];
    trackEvent = jasmine.createSpy('trackEvent');
    openExternalWebpage = jasmine.createSpy('openExternalWebpage');
    announce = jasmine.createSpy('announce');
    getTranslation = jasmine
      .createSpy('getTranslation')
      .and.callFake(() => of(en));
    split.set(false);
    backupAt = undefined;
    speech.available = false;
    stored.greenBeans.set([]);
    stored.roastingMachines.set([]);

    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideRouter([]),
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: UIHelper, useValue: { openExternalWebpage } },
        { provide: SettingsStore, useValue: { settings: stored.settings } },
        {
          provide: PreparationStore,
          useValue: { entries: stored.preparations },
        },
        { provide: MillStore, useValue: { entries: stored.mills } },
        { provide: WaterStore, useValue: { entries: stored.waters } },
        { provide: VesselStore, useValue: { entries: stored.vessels } },
        { provide: GreenBeanStore, useValue: { entries: stored.greenBeans } },
        {
          provide: RoastingMachineStore,
          useValue: { entries: stored.roastingMachines },
        },
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: { attachOnEvent: () => NEVER, getScale: () => undefined },
        },
        { provide: TextToSpeechService, useValue: speech },
        {
          provide: BackupCommands,
          useValue: { lastAutomaticBackup: () => Promise.resolve(backupAt) },
        },
        { provide: TabletLayoutService, useValue: { split } },
        {
          provide: TranslateLoader,
          useValue: { getTranslation },
        },
        {
          provide: UIHealthKit,
          useValue: { isAvailable: () => Promise.reject(new Error('none')) },
        },
        {
          provide: Platform,
          useValue: { is: () => false, pause: NEVER, resume: NEVER },
        },
        { provide: Announcer, useValue: { announce } },
        { provide: UIAlert, useValue: {} },
        { provide: ShareService, useValue: {} },
        {
          provide: SettingsCommands,
          useValue: {
            change: (patch: Partial<ISettings>) => {
              Object.assign(settings, patch);
              saved();
              return Promise.resolve(true);
            },
          },
        },
      ],
    });
    TestBed.overrideComponent(ProfilePage, {
      remove: {
        imports: [
          SettingsGroupComponent,
          DeviceContentComponent,
          LogContentComponent,
        ],
      },
      add: { imports: [GroupStub, DeviceContentStub, LogContentStub] },
    });
    useLanguage('en');
  });

  function useLanguage(language: 'en' | 'de'): void {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation(language, language === 'en' ? en : de);
    translate.use(language);
  }

  function open() {
    saved();
    const fixture = TestBed.createComponent(ProfilePage);
    fixture.detectChanges();
    return fixture;
  }

  function render(): HTMLElement {
    return open().nativeElement as HTMLElement;
  }

  it('has a page heading, three groups and entries named by title and description', () => {
    const page = render();

    const headings = [...page.querySelectorAll('[role="heading"], h1, h2')];
    expect(
      headings.map((heading) => [
        heading.getAttribute('aria-level') ?? heading.tagName.slice(1),
        accessibleName(heading),
      ]),
    ).toEqual([
      ['1', 'Profile'],
      ['2', 'Equipment'],
      ['2', 'Insights'],
      ['2', 'Settings'],
    ]);
    const names = entries(page).map(accessibleName);
    expect(names.slice(0, ENTRY_NAMES.length)).toEqual(ENTRY_NAMES);
    expect(
      names.slice(ENTRY_NAMES.length).map((name) => name.split(' ')[0]),
    ).toEqual(GROUP_NAMES.map((name) => name.split(' ')[0]));
    // The dot before "None added yet" is not read.
    for (const dot of page.querySelectorAll('.setup-dot')) {
      expect(dot.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('lists water after the grinders once switched on', () => {
    settings.show_water_section = true;
    const page = render();

    expect(
      entries(page)
        .map(accessibleName)
        .slice(0, ENTRY_NAMES.length + 1),
    ).toEqual([
      ...ENTRY_NAMES.slice(0, 3),
      'Water None added yet',
      ...ENTRY_NAMES.slice(3),
    ]);
  });

  it('names the entries with the glossary terms in German', () => {
    useLanguage('de');
    const page = render();

    const names = entries(page).map(accessibleName);
    for (const [index, term] of [
      [0, 'Zubereitungen'],
      [1, 'Felder'],
      [2, 'Mühlen'],
      [3, 'Statistiken'],
      [5, 'Geräte'],
      [12, 'Info'],
    ] as const) {
      expect(names[index]).toMatch(new RegExp(`^${term} `));
    }
  });

  it('shows the icon of every entry', async () => {
    defineIcon();
    // The app registers its own icons at start; the page adds the others.
    (
      AppComponent.prototype as unknown as { addAllCustomIcons(): void }
    ).addAllCustomIcons();
    settings.show_water_section = true;
    settings.show_graph_section = true;
    settings.show_roasting_section = true;
    preparations = [sanremoYou()];
    const page = render();
    document.body.appendChild(page);

    try {
      const icons = [
        ...page.querySelectorAll<HTMLElement>('ion-item ion-icon'),
      ];
      // Water, reference graphs, green beans, roasting machines, barista mode.
      expect(icons.length).toBe(ENTRY_NAMES.length + GROUP_NAMES.length + 5);
      const drawn = (icon: HTMLElement) =>
        (icon.shadowRoot?.querySelector('svg')?.childElementCount ?? 0) > 0;
      for (let wait = 0; wait < 1000 && !icons.every(drawn); wait++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      for (const icon of icons) {
        expect(drawn(icon)).withContext(icon.getAttribute('name')).toBeTrue();
      }
    } finally {
      page.remove();
    }
  });

  it('opens each community link of the footer by its named button', () => {
    const page = render();

    const links = [...page.querySelectorAll<HTMLElement>('.social-link')];
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
      'Instagram',
      'Facebook',
      'GitHub',
      'Discord',
    ]);
    for (const link of links) {
      link.click();
    }

    expect(openExternalWebpage.calls.allArgs()).toEqual([
      ['https://www.instagram.com/beanconqueror/'],
      ['https://www.facebook.com/Beanconqueror/'],
      ['https://github.com/graphefruit/Beanconqueror'],
      ['https://discord.gg/vDzA5dZjG8'],
    ]);
  });

  it('shows no count for a section without entries, so its entry shows the setup hint', () => {
    const page = open().componentInstance;

    expect(page.preparations()).toBeUndefined();
    expect(page.mills()).toBeUndefined();
    expect(page.waters()).toBeUndefined();
  });

  it('counts one entry with the singular text and more with the plural text', () => {
    preparations = [new Preparation()];
    mills = times(2, () => new Mill());
    waters = times(3, () => new Water());

    const page = open().componentInstance;

    expect(page.preparations()).toEqual({
      key: 'PROFILE_PREPARATIONS_COUNT_ONE',
      params: { count: 1 },
    });
    expect(page.mills()).toEqual({
      key: 'PROFILE_MILLS_COUNT_OTHER',
      params: { count: 2 },
    });
    expect(page.waters()).toEqual({
      key: 'PROFILE_WATERS_COUNT_OTHER',
      params: { count: 3 },
    });
  });

  it('only uses count texts that exist in English', () => {
    const keys: string[] = [];
    for (const count of [1, 2]) {
      preparations = times(count, () => new Preparation());
      mills = times(count, () => new Mill());
      waters = times(count, () => new Water());
      const page = open().componentInstance;
      keys.push(page.preparations().key, page.mills().key, page.waters().key);
    }

    const texts: Record<string, unknown> = en;
    for (const key of keys) {
      expect(typeof texts[key])
        .withContext(key)
        .toBe('string');
    }
  });

  it('leaves archived entries out of the counts', () => {
    preparations = [archived(new Preparation())];
    mills = [new Mill(), archived(new Mill())];
    waters = [archived(new Water()), new Water(), new Water()];

    const page = open().componentInstance;

    expect(page.preparations()).toBeUndefined();
    expect(page.mills()?.params.count).toBe(1);
    expect(page.waters()?.params.count).toBe(2);
  });

  it('lists water only while the water section is switched on', () => {
    const page = open().componentInstance;
    expect(page.waterSectionVisible()).toBeFalse();

    settings.show_water_section = true;
    saved();
    expect(page.waterSectionVisible()).toBeTrue();

    settings.show_water_section = false;
    saved();
    expect(page.waterSectionVisible()).toBeFalse();
  });

  it('lists the vessels once there is one or a current method has their field on', () => {
    const page = open().componentInstance;
    expect(page.vesselsVisible()).toBeFalse();

    const method = new Preparation();
    method.use_custom_parameters = true;
    method.manage_parameters.vessel = true;
    preparations = [method];
    saved();
    expect(page.vesselsVisible()).toBeTrue();

    preparations = [];
    saved();
    stored.vessels.set([{ finished: true }, { finished: false }]);
    expect(page.vesselsVisible()).toBeTrue();
    expect(page.vessels()?.params.count).toBe(1);
    stored.vessels.set([]);
  });

  function sanremoYou(): Preparation {
    const preparation = new Preparation();
    preparation.type = PREPARATION_TYPES.SANREMO_YOU;
    return preparation;
  }

  it('lists the barista mode while an active Sanremo YOU method exists', () => {
    preparations = [new Preparation(), archived(sanremoYou())];
    const page = open().componentInstance;
    expect(page.baristaMode()).toBeUndefined();

    preparations.push(sanremoYou());
    saved();
    expect(page.baristaMode()?.link).toBe('/baristamode');

    archived(preparations[2]);
    saved();
    expect(page.baristaMode()).toBeUndefined();
  });

  it('lists the reference graphs only while they are switched on', () => {
    const page = open().componentInstance;
    const links = (entries: readonly { link: string }[]) =>
      entries.map((entry) => entry.link);
    expect(links(page.insights())).toEqual([
      '/home/profile/statistic',
      '/helper',
    ]);

    settings.show_graph_section = true;
    saved();
    expect(links(page.insights())).toContain('/home/profile/graph');
  });

  it('lists green coffee and roasting machines with their counts while roasting is switched on', () => {
    stored.greenBeans.set([
      { finished: false },
      { finished: false },
      { finished: true },
    ]);
    stored.roastingMachines.set([{ finished: false }]);
    const page = open().componentInstance;
    expect(page.roastingVisible()).toBeFalse();

    settings.show_roasting_section = true;
    saved();
    expect(page.roastingVisible()).toBeTrue();
    expect(page.greenBeans()).toEqual({
      key: 'PROFILE_GREEN_BEANS_COUNT_OTHER',
      params: { count: 2 },
    });
    expect(page.roastingMachines()).toEqual({
      key: 'PROFILE_ROASTING_MACHINES_COUNT_ONE',
      params: { count: 1 },
    });
    const texts: Record<string, unknown> = en;
    expect(typeof texts[page.greenBeans()?.key ?? '']).toBe('string');
    expect(typeof texts[page.roastingMachines()?.key ?? '']).toBe('string');
  });

  it('only uses entry texts that exist in English', () => {
    preparations = [sanremoYou()];
    settings.show_graph_section = true;
    settings.show_roasting_section = true;
    const page = open().componentInstance;

    const texts = en as Translations;
    for (const row of page.equipment()) {
      for (const key of [row.title, row.state.key]) {
        expect(translated(texts, key)).withContext(key).toBeDefined();
      }
    }
    for (const entry of page.insights()) {
      for (const key of [entry.title, entry.description]) {
        expect(translated(texts, key)).withContext(key).toBeDefined();
      }
    }
    for (const row of page.groupRows()) {
      for (const key of [row.title, ...row.state.map((part) => part.key)]) {
        expect(translated(texts, key)).withContext(key).toBeDefined();
      }
    }
  });

  it('takes the time when the hub shows, before the minute of the clock has come', async () => {
    const now = spyOn(Date, 'now').and.returnValue(
      new Date(2026, 2, 1, 23, 59, 50).getTime(),
    );
    const fixture = open();
    now.and.returnValue(new Date(2026, 2, 2, 0, 0, 40).getTime());
    backupAt = new Date(2026, 2, 1, 10, 0, 0).getTime();

    await fixture.componentInstance.ionViewWillEnter();

    const data = fixture.componentInstance
      .groupRows()
      .find((row) => row.group === 'daten');
    expect(data?.state).toEqual([{ key: 'PROFILE_HUB.BACKUP_YESTERDAY' }]);
  });

  it('says the state of each group as a sentence', async () => {
    useLanguage('de');
    settings.brew_rating = 5;
    settings.brew_save_automatic_active = false;
    backupAt = Date.now() - 14 * 24 * 60 * 60 * 1000 - 1000;
    const fixture = open();
    await fixture.componentInstance.ionViewWillEnter();
    fixture.detectChanges();
    const names = entries(fixture.nativeElement as HTMLElement).map(
      accessibleName,
    );

    expect(names).toContain('Geräte Keine Waage eingerichtet');
    expect(names).toContain('Brühen Bewertung bis 5 , Autospeichern aus');
    expect(names).toContain('Daten & Sicherung Keine Sicherung seit 14 Tagen');
    expect(names).toContain(
      'Datenschutz & Verbindungen Nichts verlässt das Gerät',
    );
  });

  it('opens a group as its own page on a phone', () => {
    const page = render();
    const rows = [...page.querySelectorAll('ion-item')].filter((item) =>
      accessibleName(item).startsWith('Brewing'),
    );
    expect(rows.length).toBe(1);
    expect(page.querySelector('app-settings-group')).toBeNull();
  });

  it('opens the fields of brews and beans from an entry of their own', () => {
    const page = render();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(
      true,
    );

    entries(page)
      .find((item) => accessibleName(item).startsWith('Fields '))
      ?.click();

    expect(navigate).toHaveBeenCalledOnceWith(
      ['/home/profile/fields'],
      undefined,
    );
  });

  it('shows the chosen group beside the hub on a wide tablet', () => {
    split.set(true);
    const fixture = open();
    const page = fixture.nativeElement as HTMLElement;

    const current = () =>
      [...page.querySelectorAll('ion-item[aria-current="true"]')].map(
        (item) => accessibleName(item).split(' ')[0],
      );
    expect(current()).toEqual(['Devices']);
    expect(
      accessibleName(page.querySelector('ion-item[aria-current="true"]')),
    ).toMatch(/current$/);
    expect(page.querySelector('#profile-group-title')?.textContent).toBe(
      'Devices',
    );

    fixture.componentInstance.select('daten');
    fixture.detectChanges();
    expect(current()).toEqual(['Data']);
    expect(page.querySelector('#profile-group-title')?.textContent).toBe(
      'Data & backup',
    );
  });

  it('shows drawings for what is brewed with and the signs of the rest on the same tile', () => {
    settings.show_water_section = true;
    preparations = [sanremoYou()];
    const pictures = [...render().querySelectorAll('app-thumb')];

    expect(
      pictures.map((picture) => picture.querySelector('ion-icon')?.name),
    ).toEqual([
      'beanconqueror-preparation-bialetti',
      'list-outline',
      'beanconqueror-mill',
      'beanconqueror-nodo-droplet',
      'beanconqueror-preparation-sanremo-you',
    ]);
    expect(
      pictures.map((picture) => picture.classList.contains('drawn')),
    ).toEqual([true, false, true, false, true]);
  });

  it('warns with a dot of missing methods and grinders only', () => {
    settings.show_water_section = true;
    const dotted = entries(render()).filter((row) =>
      row.querySelector('.setup-dot'),
    );
    expect(dotted.map(accessibleName)).toEqual([
      'Preparations None added yet',
      'Grinders None added yet',
    ]);
  });

  it('has a full dot at the devices only while the scale is connected, a ring while it is set up', () => {
    const connected = signal('');
    spyOn(TestBed.inject(DeviceState), 'connectedId').and.callFake((kind) =>
      kind === BluetoothTypes.SCALE ? connected() : '',
    );
    const fixture = open();
    const standing = () =>
      (fixture.nativeElement as HTMLElement).querySelector('app-standing');
    expect(standing()).toBeNull();

    settings.scale_id = 'S1';
    settings.scale_type = ScaleType.LUNAR;
    saved();
    fixture.detectChanges();
    expect(standing()?.classList).not.toContain('on');
    expect(standing()?.textContent).toContain('not connected');

    connected.set('S1');
    fixture.detectChanges();
    expect(standing()?.classList).toContain('on');
    expect(standing()?.textContent).toMatch(/ connected\s*$/);
  });

  it('keeps a very long nickname beside the title, and below it over the whole width at large text', () => {
    settings.user = {
      ...settings.user,
      nickname: 'Maximiliane-Friederike vom Kaffeekontor'.repeat(3),
    };
    const beside = render();
    const name = beside.querySelector('ion-header .nickname');
    expect(name?.textContent).toBe(settings.user.nickname);
    expect(beside.querySelector('app-list-head .lead')).toBeNull();

    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    try {
      const below = render();
      expect(below.querySelector('.nickname')).toBeNull();
      expect(below.querySelector('app-list-head .lead')?.textContent).toBe(
        settings.user.nickname,
      );
      // The words need the room.
      expect(below.querySelector('app-thumb, .sign')).toBeNull();
    } finally {
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
  });

  it('keeps the hits while a switch in one is pressed, and finds them anew on coming back from a setting', async () => {
    const fixture = open();
    const page = fixture.nativeElement as HTMLElement;
    const outlet = document.createElement('ion-router-outlet');
    outlet.append(page);
    document.body.append(outlet);
    const hits = () =>
      page.querySelectorAll('app-hub-search :is(.switch-hit, ion-item)').length;
    const drawn = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    try {
      fixture.componentInstance.search('scale timer on new brew');
      await drawn();
      const before = hits();

      // Each of the two timers has a row of its own once they differ.
      settings.bluetooth_scale_stop_timer_on_brew =
        !settings.bluetooth_scale_reset_timer_on_brew;
      saved();
      await drawn();
      expect(hits()).toBe(before);

      page.dispatchEvent(new CustomEvent('ionViewWillEnter'));
      await drawn();
      expect(hits()).not.toBe(before);
    } finally {
      outlet.remove();
    }
  });

  it('resets a search without hits by its button and puts the focus in the field', async () => {
    const fixture = open();
    const page = fixture.nativeElement as HTMLElement;
    document.body.append(page);
    try {
      fixture.componentInstance.search('xylophone');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const none = page.querySelector('app-empty-state');
      expect(none?.textContent).toContain('No setting matches “xylophone”.');

      none.querySelector('button').click();
      fixture.detectChanges();

      expect(fixture.componentInstance.query()).toBe('');
      expect(page.querySelector('app-empty-state')).toBeNull();
      await until(
        () =>
          document.activeElement === page.querySelector('ion-searchbar input'),
      );
      expect(document.activeElement).toBe(
        page.querySelector('ion-searchbar input'),
      );
    } finally {
      page.remove();
    }
  });

  it('gives each column of a wide tablet a head and a page of its own, and the phone one', () => {
    const phone = render();
    expect(phone.querySelectorAll('ion-header').length).toBe(1);
    expect(phone.querySelectorAll('ion-content').length).toBe(1);

    split.set(true);
    const tablet = render();
    expect(
      [...tablet.querySelectorAll('ion-header :is(h1, h2)')].map((title) => [
        title.tagName,
        title.textContent?.trim(),
      ]),
    ).toEqual([
      ['H1', 'Profile'],
      ['H2', 'Devices'],
    ]);
    // A page has one banner and one main part.
    const parts = [...tablet.querySelectorAll('ion-header, ion-content')];
    expect(parts.map((part) => part.hasAttribute('noLandmark'))).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  it('opens a search hit in its group with focus on the setting', async () => {
    const page = open().componentInstance;
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(
      true,
    );

    await page.openSetting('brew.wakeLock');
    expect(navigate).toHaveBeenCalledWith(['/home/profile/settings/bruehen'], {
      queryParams: { focus: 'brew.wakeLock' },
    });
    // A device setting is on the page of its device.
    await page.openSetting('scale.tareOnOpen');
    expect(navigate).toHaveBeenCalledWith(
      ['/home/profile/settings/geraete/waage'],
      { queryParams: { focus: 'scale.tareOnOpen' } },
    );

    navigate.calls.reset();
    await page.openSetting('no.such.setting');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens a value of the scale for everything on its own page, and on the scale page while none is set up', async () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(
      true,
    );
    await open().componentInstance.openSetting('scale.commandDelay');
    expect(navigate).toHaveBeenCalledWith(
      ['/home/profile/settings/geraete/waage'],
      { queryParams: { focus: 'scale.commandDelay' } },
    );

    settings.scale_id = 'S1';
    settings.scale_setups = [
      { id: 'S2', role: 'espresso' },
      { id: 'S1', role: 'all' },
    ];
    settings.known_bluetooth_devices = ['S1', 'S2'].map((id) => ({
      kind: BluetoothTypes.SCALE,
      type: 'LUNAR',
      id,
      name: id,
      label: '',
      last_connected: 0,
      platform: '' as const,
    }));
    const page = open().componentInstance;
    await page.openSetting('scale.stayConnected');
    expect(navigate).toHaveBeenCalledWith(
      ['/home/profile/settings/geraete/waage-2'],
      { queryParams: { focus: 'scale.setup.stayConnected' } },
    );
    // What holds for both scales stays on the scale page.
    await page.openSetting('scale.tareOnOpen');
    expect(navigate).toHaveBeenCalledWith(
      ['/home/profile/settings/geraete/waage'],
      { queryParams: { focus: 'scale.tareOnOpen' } },
    );
  });

  it('opens a search hit beside the hub on a wide tablet', async () => {
    split.set(true);
    const fixture = open();
    const navigate = spyOn(TestBed.inject(Router), 'navigate');

    await fixture.componentInstance.openSetting('privacy.analytics');
    fixture.detectChanges();
    expect(fixture.componentInstance.selected()).toBe('datenschutz');
    expect(navigate).not.toHaveBeenCalled();

    // The logs and the page of a device open beside the hub as well.
    await fixture.componentInstance.openSetting('logs.bluetooth');
    fixture.detectChanges();
    expect(fixture.componentInstance.selected()).toBe('info');
    expect(fixture.componentInstance.panePage()).toBe('logs');

    await fixture.componentInstance.openSetting('scale.tareOnOpen');
    fixture.detectChanges();
    expect(fixture.componentInstance.selected()).toBe('geraete');
    expect(fixture.componentInstance.devicePage()).toBe('waage');
    expect(navigate).not.toHaveBeenCalled();
    const page = fixture.nativeElement as HTMLElement;
    await until(() => document.activeElement?.id === 'scale.tareOnOpen');
    expect(page.querySelector('#profile-group-title')?.textContent).toBe(
      'Scale',
    );
  });

  it('opens a device page beside the hub on a wide tablet, and back leads to the devices', async () => {
    split.set(true);
    const fixture = open();
    const page = fixture.nativeElement as HTMLElement;
    const pane = fixture.debugElement.injector.get(ProfilePane);
    const title = () => page.querySelector<HTMLElement>('#profile-group-title');
    // Ionic hands the name on to the button in its shadow root.
    const back = () =>
      [...page.querySelectorAll('.group-pane ion-header ion-button')].find(
        (button) =>
          (button.getAttribute('aria-label') ??
            button.shadowRoot
              ?.querySelector('button')
              ?.getAttribute('aria-label')) === 'Back',
      );
    expect(back()).toBeUndefined();

    pane.open('waage');
    fixture.detectChanges();
    await fixture.whenStable();
    await until(() => document.activeElement === title());
    expect(title()?.textContent).toBe('Scale');
    expect(title()?.tagName).toBe('H2');
    expect(document.activeElement).toBe(title());
    // One level below the pane title, as h2 below the h1 of its own page.
    expect(
      page.querySelector('app-device-content .bq-section-title')?.tagName,
    ).toBe('H3');

    (back() as HTMLElement).click();
    TestBed.tick();
    await fixture.whenStable();
    expect(title()?.textContent).toBe('Devices');
    expect(page.querySelector('app-settings-group')).not.toBeNull();
    const scaleRow = page.querySelector('[data-pane-page="waage"]');
    await until(() => document.activeElement === scaleRow);
    expect(document.activeElement).toBe(scaleRow);
  });

  it('goes back one level beside the hub, with focus on the row that opened the page', async () => {
    split.set(true);
    const fixture = open();
    const page = fixture.nativeElement as HTMLElement;
    const title = () => page.querySelector<HTMLElement>('#profile-group-title');
    const row = (opens: string) =>
      page.querySelector<HTMLElement>(
        `.group-pane [data-pane-page="${opens}"]`,
      );
    const back = async () => {
      fixture.componentInstance.closePage();
      TestBed.tick();
      await fixture.whenStable();
    };
    const pane = fixture.debugElement.injector.get(ProfilePane);
    pane.open('waage');
    pane.open('live-graph');
    fixture.detectChanges();
    await until(() => title()?.textContent === 'Live graph');

    await back();
    expect(title()?.textContent).toBe('Scale');
    await until(() => document.activeElement === row('live-graph'));
    expect(document.activeElement).toBe(row('live-graph'));

    await back();
    expect(title()?.textContent).toBe('Devices');
    await until(() => document.activeElement === row('waage'));
    expect(document.activeElement).toBe(row('waage'));
  });

  it('locks the sliders beside the hub while the page scrolls', async () => {
    split.set(true);
    const fixture = open();
    // Hub and group take the full width, not the reading column of a tablet.
    expect((fixture.nativeElement as HTMLElement).classList).toContain(
      'bq-split-page',
    );
    const content = (fixture.nativeElement as HTMLElement).querySelector(
      '.group-pane ion-content',
    );
    const group = () =>
      fixture.debugElement.query(
        (node) => node.componentInstance instanceof GroupStub,
      ).componentInstance as GroupStub;

    content.dispatchEvent(new CustomEvent('ionScrollStart'));
    fixture.detectChanges();
    expect(group().scrolling()).toBeTrue();

    fixture.componentInstance.openSetting('scale.tareOnOpen');
    fixture.detectChanges();
    const device = fixture.debugElement.query(
      (node) => node.componentInstance instanceof DeviceContentStub,
    ).componentInstance as DeviceContentStub;
    expect(device.scrolling()).toBeTrue();
  });

  it('shows the logs beside the hub', async () => {
    split.set(true);
    const fixture = open();
    const page = fixture.nativeElement as HTMLElement;
    fixture.debugElement.injector.get(ProfilePane).open('logs');
    fixture.detectChanges();

    expect(page.querySelector('#profile-group-title')?.textContent).toBe(
      'Logs',
    );
    expect(page.querySelector('app-log-content')).not.toBeNull();

    // Another group closes the page.
    fixture.componentInstance.select('bruehen');
    fixture.detectChanges();
    expect(page.querySelector('app-log-content')).toBeNull();
  });

  it('loads the texts for the search once per language, not with every new search', async () => {
    const fixture = open();
    for (const query of ['tare', '', 'scale', '', 'brew']) {
      fixture.componentInstance.search(query);
      fixture.detectChanges();
      await fixture.whenStable();
    }

    expect(getTranslation.calls.allArgs()).toEqual([['en']]);
  });

  it('shows the hits instead of the hub while searching', async () => {
    const fixture = open();
    const page = fixture.nativeElement as HTMLElement;
    fixture.componentInstance.search('tare scale on new brew');
    fixture.detectChanges();
    fixture.detectChanges();

    expect(page.querySelector('app-hub-search')).not.toBeNull();
    expect(page.textContent).not.toContain('Equipment');
    const toggle = page.querySelector('app-hub-search ion-toggle');
    expect(toggle?.textContent?.trim()).toBe(en.SMART_SCALE_TARE_ON_BREW);

    // The count is said once typing has paused.
    expect(announce).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(announce).toHaveBeenCalledOnceWith('1 result');

    fixture.componentInstance.search(null);
    fixture.detectChanges();
    expect(page.querySelector('app-hub-search')).toBeNull();
  });

  /** The settings a search in German finds. */
  async function found(query: string): Promise<string[]> {
    useLanguage('de');
    getTranslation.and.callFake((lang: string) => of(lang === 'de' ? de : en));
    const fixture = open();
    fixture.componentInstance.search(query);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const hits = (fixture.nativeElement as HTMLElement).querySelectorAll(
      'app-hub-search .hit',
    );
    return [...hits].map((hit) => hit.parentElement?.textContent.trim());
  }

  it('leads from the search for a grinder to the list of the grinders', async () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(
      true,
    );
    const fixture = open();
    await fixture.componentInstance.openSetting('mills.connect');
    expect(navigate).toHaveBeenCalledOnceWith(['/home/profile/mills']);
  });

  it('finds the pitch of the voice in a store build where the app speaks', async () => {
    const { production } = environment;
    environment.production = true;
    try {
      settings.text_to_speech_active = true;
      speech.available = true;
      expect(await found('Tonhöhe')).toEqual([de.TEXT_TO_SPEECH.PITCH]);
    } finally {
      environment.production = production;
    }
  });

  it('finds no pitch where the app does not speak', async () => {
    settings.text_to_speech_active = true;
    expect(await found('Tonhöhe')).toEqual([]);
  });

  it('finds the curves of the second weight for a scale that is set up, not connected', async () => {
    settings.scale_id = 'S1';
    settings.scale_type = ScaleType.TIMEMORESCALE;
    expect(await found('raus')).toEqual(
      jasmine.arrayContaining([
        de.BREW_FLOW_WEIGHT_SECOND,
        de.BREW_FLOW_WEIGHT_REALTIME_SECOND,
      ]),
    );
  });

  it('finds no curves of a second weight for another scale', async () => {
    settings.scale_id = 'S1';
    settings.scale_type = ScaleType.TIMEMORE_DOT;
    expect(await found('raus')).toEqual([]);
  });

  it('switches a plain switch right in the hit', async () => {
    const fixture = open();
    fixture.componentInstance.search('tare scale on new brew');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const toggle = (fixture.nativeElement as HTMLElement).querySelector(
      'app-hub-search ion-toggle',
    );
    toggle.dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: true } }),
    );
    await fixture.whenStable();
    expect(settings.bluetooth_scale_tare_on_brew).toBeTrue();
  });

  /** The names of the switches among the hits, in their order. */
  const switchHits = (fixture: ComponentFixture<ProfilePage>) =>
    [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(
        'app-hub-search ion-toggle',
      ),
    ].map((toggle) => toggle.textContent?.trim());

  it('keeps a switch in its place when turning it on shows the settings below it', async () => {
    settings.haptic_feedback_active = false;
    saved();
    const fixture = open();
    fixture.componentInstance.search('vibrate on scale tare');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(switchHits(fixture)).toEqual([en.HAPTIC_FEEDBACK.ACTIVATE]);

    settings.haptic_feedback_active = true;
    saved();
    fixture.detectChanges();

    expect(switchHits(fixture)).toEqual([en.HAPTIC_FEEDBACK.ACTIVATE]);
    expect(
      (
        fixture.nativeElement as HTMLElement
      ).querySelector<HTMLIonToggleElement>('app-hub-search ion-toggle')
        .checked,
    ).toBeTrue();

    // A new query finds what shows by now.
    fixture.componentInstance.search('vibrate on scale tar');
    fixture.detectChanges();
    expect(switchHits(fixture)).toEqual([en.HAPTIC_FEEDBACK.TARE]);
  });

  it('opens the switch above a hit that was hidden since it was found', async () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(
      true,
    );
    settings.haptic_feedback_active = false;
    saved();
    await open().componentInstance.openSetting('haptic.tare');

    expect(navigate.calls.mostRecent().args[1]).toEqual({
      queryParams: { focus: 'haptic.active' },
    });
  });

  it('opens a community link in the browser and counts the click', () => {
    const page = open().componentInstance;
    const discord = page.socialLinks.find((link) => link.name === 'Discord');

    page.openSocialLink(discord);

    expect(trackEvent).toHaveBeenCalledWith(
      LINK_TRACKING.TITLE,
      LINK_TRACKING.ACTIONS.DISCORD,
    );
    expect(openExternalWebpage).toHaveBeenCalledWith(
      'https://discord.gg/vDzA5dZjG8',
    );
  });

  it('updates a count when its section changes', () => {
    const page = open().componentInstance;

    preparations.push(new Preparation());
    saved();
    expect(page.preparations()?.params.count).toBe(1);

    mills.push(new Mill(), new Mill());
    saved();
    expect(page.mills()?.params.count).toBe(2);

    waters.push(new Water());
    saved();
    expect(page.waters()?.params.count).toBe(1);

    archived(mills[0]);
    saved();
    expect(page.mills()?.params.count).toBe(1);
  });

  it('renders a change of the stores, with no event of its own', () => {
    const fixture = open();
    const page = fixture.nativeElement as HTMLElement;

    settings.show_water_section = true;
    waters = [new Water()];
    saved();
    fixture.detectChanges();

    expect(entries(page).map(accessibleName)[3]).toBe('Water 1 water');
  });
});
