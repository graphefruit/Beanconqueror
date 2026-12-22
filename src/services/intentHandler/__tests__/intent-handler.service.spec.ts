import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { App, type URLOpenListenerEvent } from '@capacitor/app';
import { AppWeb } from '@capacitor/app/dist/esm/web';
import { TranslateService } from '@ngx-translate/core';

import { SanremoProfileLinks } from '../../../app/sanremo/sanremo-profile-links.service';
import { Settings } from '../../../classes/settings/settings';
import IntentHandlerTracking from '../../../data/tracking/intentHandlerTracking';
import QR_TRACKING from '../../../data/tracking/qrTracking';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import type { IHandoffEnvelope } from '../../../interfaces/brew/IHandoff';
import {
  BrewImportRollbackError,
  BrewImportService,
  type IBrewImportResult,
} from '../../brewImport/brew-import.service';
import { CoffeeBluetoothDevicesService } from '../../coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { QuickActionService } from '../../quickAction/quick-action.service';
import { ServerCommunicationService } from '../../serverCommunication/server-communication.service';
import { UIAlert } from '../../uiAlert';
import { UIAnalytics } from '../../uiAnalytics';
import { UIBeanHelper } from '../../uiBeanHelper';
import { UIBeanStorage } from '../../uiBeanStorage';
import { UIBrewHelper } from '../../uiBrewHelper';
import { UIBrewStorage } from '../../uiBrewStorage';
import { UIHelper } from '../../uiHelper';
import { UILog } from '../../uiLog';
import { UIMillStorage } from '../../uiMillStorage';
import { UIPreparationStorage } from '../../uiPreparationStorage';
import { UISettingsStorage } from '../../uiSettingsStorage';
import { VisualizerService } from '../../visualizerService/visualizer-service.service';
import {
  IntentHandlerService,
  isWebsitePageWithoutData,
} from '../intent-handler.service';

async function gzipBase64Url(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  const gzipped = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = '';
  gzipped.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function handoffUrl(payload: string): string {
  const chunks = payload.match(/.{1,400}/g) ?? [''];
  const params = [`len=${payload.length}`];
  chunks.forEach((chunk, index) => {
    params.push(`shareBrew${index}=${chunk}`);
  });
  return `beanconqueror://ADD_BREW?${params.join('&')}`;
}

function batchHandoffUrl(payload: string): string {
  return handoffUrl(payload).replace(
    'beanconqueror://ADD_BREW?',
    'beanconqueror://ADD_BREWS?',
  );
}

function withTrailingSlash(url: string): string {
  return url.replace('?', '/?');
}

function validEnvelope(
  overrides: Partial<IHandoffEnvelope> = {},
): IHandoffEnvelope {
  return {
    v: 1,
    app: { name: 'Sender', version: '1.0' },
    brew: {
      date: '2026-09-20T12:00:00.000Z',
      doseIn: { value: 18, unit: 'g' },
      waterIn: { value: 300, unit: 'ml' },
      beverageOut: { value: 240, unit: 'g' },
      brewTime: 210,
      temperature: 93,
      ratio: 16.7,
      grindSize: '42',
      grinderRpm: 60,
      grinderName: 'Any grinder',
      preparationMethod: 'Any brewer',
      bloomTime: 35,
      firstDripTime: 12,
      note: 'A completed brew',
    },
    bean: { name: 'Any coffee' },
    flow: {
      fidelity: 'full',
      t: [0, 1000, 1000],
      waterDispensed: [0, 125, 125],
      weight: [0, 50, 75],
      temperature: [91, 92, 93],
    },
    metrics: [
      {
        key: 'targetTemperature',
        name: 'Target temp',
        unit: '°C',
        kind: 'target',
        t: [0, 200000],
        v: [93, 93],
      },
    ],
    imported: {
      source: 'any-sender',
      sourceName: 'Any Sender',
      sourceUrl: 'https://example.com/brew/1',
      device: 'Any brewer',
      schema: 1,
      params: { recipe: 'abc123' },
    },
    ...overrides,
  };
}

function importResult(beanUuid: string): IBrewImportResult {
  return {
    brew: { bean: beanUuid } as IBrewImportResult['brew'],
    brewFlow: {} as IBrewImportResult['brewFlow'],
  };
}

describe('isWebsitePageWithoutData', () => {
  for (const link of [
    'https://beanconqueror.com/app/',
    'https://beanconqueror.com/app/userbean/',
    'https://beanconqueror.com/app/userbean',
    'https://www.beanconqueror.com/app/nfc/',
  ]) {
    it(`only opens the app for the website page ${link}`, () => {
      expect(isWebsitePageWithoutData(link)).toBeTrue();
    });
  }

  for (const link of [
    'https://beanconqueror.com/app/userbean/?shareUserBean0=AAA',
    'https://beanconqueror.com/app/userbean?shareUserBean0=AAA',
    'https://beanconqueror.com/app/roaster/bean.html?id=ROASTER1',
    'https://beanconqueror.com/app/nfc/#3E95E1/DETAIL',
    'https://beanconqueror.com/?qr=ROASTER1',
    'https://beanconqueror.com/',
    'beanconqueror://ADD_BEAN_ONLINE?id=ROASTER1',
    'beanconqueror://int/bean/3E95E1/DETAIL',
  ]) {
    it(`hands ${link} to the import`, () => {
      expect(isWebsitePageWithoutData(link)).toBeFalse();
    });
  }
});

describe('IntentHandlerService', () => {
  let service: IntentHandlerService;
  let uiHelper: jasmine.SpyObj<UIHelper>;
  let uiLog: jasmine.SpyObj<UILog>;
  let serverCommunicationService: jasmine.SpyObj<ServerCommunicationService>;
  let uiBeanHelper: jasmine.SpyObj<UIBeanHelper>;
  let uiAlert: jasmine.SpyObj<UIAlert>;
  let uiAnalytics: jasmine.SpyObj<UIAnalytics>;
  let translate: jasmine.SpyObj<TranslateService>;
  let visualizerService: jasmine.SpyObj<VisualizerService>;
  let brewImportService: jasmine.SpyObj<BrewImportService>;
  let beanStorage: jasmine.SpyObj<UIBeanStorage>;
  let millStorage: jasmine.SpyObj<UIMillStorage>;
  let preparationStorage: jasmine.SpyObj<UIPreparationStorage>;
  let brewStorage: jasmine.SpyObj<UIBrewStorage>;
  let settingsStorage: jasmine.SpyObj<UISettingsStorage>;
  let quickActions: jasmine.SpyObj<QuickActionService>;
  let platform: jasmine.SpyObj<Platform>;
  let sanremoLinks: { open: jasmine.Spy };
  let envelope: IHandoffEnvelope;
  let url: string;

  beforeEach(async () => {
    const eventEmitter = {
      subscribe: () => ({ unsubscribe: () => undefined }),
    };

    uiHelper = jasmine.createSpyObj('UIHelper', ['isBeanconqurorAppReady']);
    sanremoLinks = { open: jasmine.createSpy('open').and.resolveTo('saved') };
    uiLog = jasmine.createSpyObj('UILog', ['log', 'error']);
    serverCommunicationService = jasmine.createSpyObj(
      'ServerCommunicationService',
      ['getBeanInformation'],
    );
    uiBeanHelper = jasmine.createSpyObj('UIBeanHelper', [
      'addScannedQRBean',
      'addUserSharedBean',
      'chooseNFCTagAction',
      'detailBeanByInternalShareCode',
      'editBeanByInternalShareCode',
    ]);
    uiAlert = jasmine.createSpyObj('UIAlert', [
      'showLoadingSpinner',
      'hideLoadingSpinner',
      'setLoadingSpinnerMessage',
      'showMessage',
      'showConfirm',
      'isLoadingSpinnerShown',
      'presentCustomPopover',
    ]);
    uiAnalytics = jasmine.createSpyObj('UIAnalytics', ['trackEvent']);
    platform = jasmine.createSpyObj<Platform>('Platform', ['is']);
    platform.is.and.callFake((name) => name === 'capacitor');
    quickActions = jasmine.createSpyObj<QuickActionService>(
      'QuickActionService',
      ['open'],
    );
    translate = jasmine.createSpyObj('TranslateService', [
      'instant',
      'getCurrentLang',
    ]);
    translate.getCurrentLang.and.returnValue('en');
    visualizerService = jasmine.createSpyObj('VisualizerService', [
      'importShotWithSharedCode',
    ]);
    brewImportService = jasmine.createSpyObj('BrewImportService', [
      'ensureBeanFromHandoff',
      'canCreateBeanFromHandoff',
      'createBeanFromHandoff',
      'ensurePreparationFromHandoff',
      'canCreatePreparationFromHandoff',
      'createPreparationFromHandoff',
      'ensureMillFromHandoff',
      'canCreateMillFromHandoff',
      'createMillFromHandoff',
      'import',
    ]);
    beanStorage = jasmine.createSpyObj('UIBeanStorage', [
      'attachOnEvent',
      'getAllEntries',
      'removeByUUID',
    ]);
    millStorage = jasmine.createSpyObj('UIMillStorage', [
      'attachOnEvent',
      'getAllEntries',
      'removeByUUID',
    ]);
    preparationStorage = jasmine.createSpyObj('UIPreparationStorage', [
      'attachOnEvent',
      'getAllEntries',
      'removeByUUID',
    ]);
    brewStorage = jasmine.createSpyObj('UIBrewStorage', ['getAllEntries']);
    settingsStorage = jasmine.createSpyObj('UISettingsStorage', [
      'attachOnEvent',
      'getSettings',
    ]);

    uiHelper.isBeanconqurorAppReady.and.resolveTo();
    uiAlert.showLoadingSpinner.and.resolveTo();
    uiAlert.hideLoadingSpinner.and.resolveTo();
    uiAlert.showConfirm.and.resolveTo('YES');
    uiAlert.isLoadingSpinnerShown.and.returnValue(false);
    beanStorage.removeByUUID.and.resolveTo(true);
    millStorage.removeByUUID.and.resolveTo(true);
    preparationStorage.removeByUUID.and.resolveTo(true);
    translate.instant.and.callFake((form: string, params?: unknown) => {
      const key = form.replace(/_(?:ONE|TWO|FEW|MANY|OTHER)$/, '');
      if (
        key === 'BREW_IMPORT_BATCH_RESULT' &&
        params &&
        typeof params === 'object'
      ) {
        const counts = params as { imported: number; count: number };
        return `Imported ${counts.imported} of ${counts.count} brews`;
      }
      if (
        key === 'BREW_IMPORT_BATCH_PROGRESS' &&
        params &&
        typeof params === 'object'
      ) {
        const counts = params as { current: number; total: number };
        return `Importing ${counts.current} of ${counts.total}`;
      }
      if (
        key === 'BREW_IMPORT_CREATE_BEANS_TITLE' &&
        params &&
        typeof params === 'object'
      ) {
        const counts = params as { count: number };
        return `Create ${counts.count} coffees?`;
      }
      if (
        key === 'BREW_IMPORT_CREATE_BEANS_DESCRIPTION' &&
        params &&
        typeof params === 'object'
      ) {
        const counts = params as { count: number };
        return `Create ${counts.count} coffees before importing?`;
      }
      if (
        key === 'BREW_IMPORT_CREATE_MILLS_TITLE' &&
        params &&
        typeof params === 'object'
      ) {
        const counts = params as { count: number };
        return `Create ${counts.count} grinders?`;
      }
      if (
        key === 'BREW_IMPORT_CREATE_MILLS_DESCRIPTION' &&
        params &&
        typeof params === 'object'
      ) {
        const counts = params as { count: number };
        return `Create ${counts.count} grinders before importing?`;
      }
      return form;
    });
    brewImportService.ensureBeanFromHandoff.and.resolveTo();
    brewImportService.canCreateBeanFromHandoff.and.returnValue(true);
    brewImportService.createBeanFromHandoff.and.resolveTo();
    brewImportService.ensurePreparationFromHandoff.and.resolveTo();
    brewImportService.canCreatePreparationFromHandoff.and.returnValue(false);
    brewImportService.createPreparationFromHandoff.and.resolveTo();
    brewImportService.ensureMillFromHandoff.and.resolveTo();
    brewImportService.canCreateMillFromHandoff.and.returnValue(false);
    brewImportService.createMillFromHandoff.and.resolveTo();
    brewImportService.import.and.resolveTo(importResult('bean-imported'));
    beanStorage.attachOnEvent.and.returnValue(eventEmitter as never);
    millStorage.attachOnEvent.and.returnValue(eventEmitter as never);
    preparationStorage.attachOnEvent.and.returnValue(eventEmitter as never);
    settingsStorage.attachOnEvent.and.returnValue(eventEmitter as never);
    settingsStorage.getSettings.and.returnValue(new Settings());
    beanStorage.getAllEntries.and.returnValue([{ finished: false }] as never);
    millStorage.getAllEntries.and.returnValue([]);
    preparationStorage.getAllEntries.and.returnValue([
      { finished: false },
    ] as never);

    TestBed.configureTestingModule({
      providers: [
        IntentHandlerService,
        { provide: UIHelper, useValue: uiHelper },
        { provide: UILog, useValue: uiLog },
        {
          provide: ServerCommunicationService,
          useValue: serverCommunicationService,
        },
        { provide: UIBeanHelper, useValue: uiBeanHelper },
        UIBrewHelper,
        { provide: UIAlert, useValue: uiAlert },
        { provide: UIAnalytics, useValue: uiAnalytics },
        { provide: UIBeanStorage, useValue: beanStorage },
        { provide: UIPreparationStorage, useValue: preparationStorage },
        { provide: TranslateService, useValue: translate },
        { provide: VisualizerService, useValue: visualizerService },
        { provide: BrewImportService, useValue: brewImportService },
        { provide: UIBeanStorage, useValue: beanStorage },
        { provide: UIMillStorage, useValue: millStorage },
        { provide: UIPreparationStorage, useValue: preparationStorage },
        { provide: UIBrewStorage, useValue: brewStorage },
        { provide: UISettingsStorage, useValue: settingsStorage },
        {
          provide: ModalController,
          useValue: jasmine.createSpyObj('ModalController', ['create']),
        },
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: {},
        },
        { provide: QuickActionService, useValue: quickActions },
        { provide: Platform, useValue: platform },
        { provide: SanremoProfileLinks, useValue: sanremoLinks },
      ],
    });

    service = TestBed.inject(IntentHandlerService);
    envelope = validEnvelope();
    url = handoffUrl(await gzipBase64Url(envelope));
  });

  describe('the links of the quick actions', () => {
    let open: jasmine.Spy;

    beforeEach(() => {
      open = quickActions.open.and.resolveTo();
    });

    for (const [link, type] of [
      ['beanconqueror://START_BREW', 'Brew'],
      ['beanconqueror://NEW_BEAN', 'Bean'],
      ['beanconqueror://NEW_PREPARATION', 'Preparation'],
      ['beanconqueror://NEW_MILL', 'Mill'],
      ['beanconqueror://OPEN_BREWS', 'Brews'],
    ]) {
      it(`${link} opens the ${type} quick action`, async () => {
        await service.handleDeepLink(link);

        expect(open).toHaveBeenCalledOnceWith(type);
        expect(uiAlert.showMessage.calls.count()).toBe(0);
      });
    }

    it('also takes small letters and a trailing slash', async () => {
      await service.handleDeepLink('beanconqueror://new_mill/');

      expect(open).toHaveBeenCalledOnceWith('Mill');
    });

    it('takes no link that only begins like one', async () => {
      await service.handleDeepLink('beanconqueror://NEW_BEANS');

      expect(open).not.toHaveBeenCalled();
      expect(uiAlert.showMessage.calls.count()).toBe(1);
    });
  });

  it('imports a brew handoff when the user has no mill', async () => {
    await service.handleDeepLink(url);

    expect(brewImportService.import).toHaveBeenCalledOnceWith(envelope);
    expect(uiAlert.showMessage).toHaveBeenCalledWith(
      'BREW_IMPORT_SUCCESSFUL',
      undefined,
      undefined,
      true,
    );
  });

  it('blocks brew handoff import with the import message when no bean fallback exists', async () => {
    beanStorage.getAllEntries.and.returnValue([]);

    await service.handleDeepLink(url);

    expect(brewImportService.import).not.toHaveBeenCalled();
    expect(uiAlert.showLoadingSpinner).not.toHaveBeenCalled();
    expect(uiAlert.presentCustomPopover).toHaveBeenCalledWith(
      'CANT_IMPORT_BREW_TITLE',
      'CANT_IMPORT_BREW_DESCRIPTION',
      'UNDERSTOOD',
    );
    expect(uiAlert.showMessage).not.toHaveBeenCalledWith(
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    );
  });

  it('blocks brew handoff import with the import message when no preparation fallback exists', async () => {
    preparationStorage.getAllEntries.and.returnValue([]);

    await service.handleDeepLink(url);

    expect(brewImportService.import).not.toHaveBeenCalled();
    expect(uiAlert.showLoadingSpinner).not.toHaveBeenCalled();
    expect(uiAlert.presentCustomPopover).toHaveBeenCalledWith(
      'CANT_IMPORT_BREW_TITLE',
      'CANT_IMPORT_BREW_DESCRIPTION',
      'UNDERSTOOD',
    );
    expect(uiAlert.showMessage).not.toHaveBeenCalledWith(
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    );
  });

  it('creates the pod bean before deciding whether the import can proceed', async () => {
    const order: string[] = [];
    beanStorage.getAllEntries.and.callFake(() => {
      order.push('read');
      return [] as never;
    });
    brewImportService.ensureBeanFromHandoff.and.callFake(() => {
      order.push('ensure');
      return Promise.resolve(undefined as never);
    });

    await service.handleDeepLink(url);

    expect(brewImportService.ensureBeanFromHandoff.calls.allArgs()).toEqual([
      [envelope],
    ]);
    expect(order[0]).toBe('ensure');
    expect(brewImportService.import.calls.count()).toBe(0);
    expect(uiAlert.showLoadingSpinner.calls.count()).toBe(0);
  });

  it('removes a handoff-created bean when the import cannot proceed', async () => {
    brewImportService.ensureBeanFromHandoff.and.resolveTo('bean-created');
    preparationStorage.getAllEntries.and.returnValue([]);

    await service.handleDeepLink(url);

    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created'],
    ]);
    expect(brewImportService.import.calls.count()).toBe(0);
  });

  it('blocks brew handoff import when only archived beans are available', async () => {
    beanStorage.getAllEntries.and.returnValue([{ finished: true }] as never);

    await service.handleDeepLink(url);

    expect(brewImportService.import).not.toHaveBeenCalled();
    expect(uiAlert.presentCustomPopover).toHaveBeenCalledWith(
      'CANT_IMPORT_BREW_TITLE',
      'CANT_IMPORT_BREW_DESCRIPTION',
      'UNDERSTOOD',
    );
  });

  it('imports a brew handoff when the library can import a brew', async () => {
    millStorage.getAllEntries.and.returnValue([{ finished: false }] as never);

    await service.handleDeepLink(url);

    expect(uiLog.log).toHaveBeenCalledWith(
      `Handle deeplink: brew (${url.length} chars)`,
    );
    expect(uiLog.log).not.toHaveBeenCalledWith('Handle deeplink: ' + url);
    expect(brewImportService.import.calls.allArgs()).toEqual([[envelope]]);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_SUCCESSFUL',
      undefined,
      undefined,
      true,
    ]);
  });

  for (const prefix of [
    'https://beanconqueror.com/app/userbean/?',
    'https://beanconqueror.com/app/userbean?',
    'https://beanconqueror.com/?',
    'beanconqueror://ADD_USER_BEAN?',
  ]) {
    it(`logs a shared bean only by its length (${prefix})`, async () => {
      const bean = 'Q'.repeat(400) + 'BeanOfSomeoneElse';
      const sharedUrl = `${prefix}shareUserBean0=${bean.slice(0, 400)}&shareUserBean1=${bean.slice(400)}`;
      uiBeanHelper.addUserSharedBean.and.resolveTo();

      await service.handleDeepLink(sharedUrl);

      expect(uiBeanHelper.addUserSharedBean.calls.allArgs()).toEqual([[bean]]);
      expect(JSON.stringify(uiLog.log.calls.allArgs())).not.toContain(
        'BeanOfSomeoneElse',
      );
      expect(uiLog.log.calls.allArgs()).toContain([
        `Handle deeplink: sharedBean (${sharedUrl.length} chars)`,
      ]);
    });
  }

  it('restores the + of a shared bean that Android hands over as a space', async () => {
    uiBeanHelper.addUserSharedBean.and.resolveTo();

    await service.handleDeepLink(
      'https://beanconqueror.com/app/userbean/?shareUserBean0=ab cd/=',
    );

    expect(uiBeanHelper.addUserSharedBean.calls.allArgs()).toEqual([
      ['ab+cd/='],
    ]);
  });

  describe('links the operating system opens in the app', () => {
    let openUrl: ((event: URLOpenListenerEvent) => void) | undefined;
    let handleDeepLink: jasmine.Spy;

    beforeEach(async () => {
      // Loads the web implementation, so the listener below is registered within one task.
      await App.removeAllListeners();
      openUrl = undefined;
      spyOn(AppWeb.prototype, 'addListener').and.callFake(
        (
          _eventName: string,
          listener: (event: URLOpenListenerEvent) => void,
        ) => {
          openUrl = listener;
          return Promise.resolve({ remove: () => Promise.resolve() });
        },
      );
      handleDeepLink = spyOn(service, 'handleDeepLink').and.resolveTo();
      service.attachOnHandleOpenUrl();
      await new Promise((resolve) => setTimeout(resolve));
    });

    it('listens for the links of the OS in the native app', () => {
      expect(openUrl).toBeDefined();
    });

    it('does not listen in the browser, which receives no links from the OS', async () => {
      openUrl = undefined;
      platform.is.and.returnValue(false);

      service.attachOnHandleOpenUrl();
      await new Promise((resolve) => setTimeout(resolve));

      expect(openUrl).toBeUndefined();
    });

    it('only opens the app for a website page without data', () => {
      openUrl({ url: 'https://beanconqueror.com/app/userbean/' });
      TestBed.tick();

      expect(handleDeepLink).not.toHaveBeenCalled();
    });

    it('hands a link with data to the import in the next change detection run', () => {
      const link = 'https://beanconqueror.com/app/userbean/?shareUserBean0=AAA';

      openUrl({ url: link });
      expect(handleDeepLink).not.toHaveBeenCalled();
      TestBed.tick();

      expect(handleDeepLink).toHaveBeenCalledOnceWith(link);
    });

    it('logs a link without its content', () => {
      openUrl({ url: 'https://beanconqueror.com/?visualizerShare=JRKJ' });

      expect(uiLog.log.calls.count()).toBe(1);
      expect(JSON.stringify(uiLog.log.calls.allArgs())).not.toContain('JRKJ');
    });

    it('handles every link that arrives before the next run, also a repeated one', () => {
      openUrl({ url: 'beanconqueror://NEW_MILL' });
      openUrl({ url: 'beanconqueror://NEW_BEAN' });
      openUrl({ url: 'beanconqueror://NEW_BEAN' });
      TestBed.tick();

      expect(handleDeepLink.calls.allArgs()).toEqual([
        ['beanconqueror://NEW_MILL'],
        ['beanconqueror://NEW_BEAN'],
        ['beanconqueror://NEW_BEAN'],
      ]);
    });

    it('handles a link only once', () => {
      openUrl({ url: 'beanconqueror://NEW_MILL' });
      TestBed.tick();
      TestBed.tick();
      openUrl({ url: 'beanconqueror://NEW_BEAN' });
      TestBed.tick();

      expect(handleDeepLink.calls.allArgs()).toEqual([
        ['beanconqueror://NEW_MILL'],
        ['beanconqueror://NEW_BEAN'],
      ]);
    });
  });

  describe('what the log holds of a link', () => {
    const logged = () => JSON.stringify(uiLog.log.calls.allArgs());

    for (const [kind, link] of [
      ['visualizer', 'https://beanconqueror.com/?visualizerShare=JRKJ'],
      ['quickAction', 'beanconqueror://NEW_MILL?note=JRKJ'],
      ['unknown', 'WIFI:S:Home;P:JRKJ;;'],
    ]) {
      it(`is the kind and the length, not the content (${kind})`, async () => {
        await service.handleQRCodeLink(link);

        expect(logged()).toContain(`${kind} (${link.length} chars)`);
        expect(logged()).not.toContain('JRKJ');
      });
    }

    it('is the whole link for the code of a roaster, which is public', async () => {
      const link = 'https://beanconqueror.com/?qr=e7ada0a6';
      spyOn(service, 'addBeanFromServer').and.resolveTo();

      await service.handleQRCodeLink(link);

      expect(logged()).toContain(link);
    });
  });

  describe('profile links of the Sanremo YOU', () => {
    // Base64 of the standard alphabet can hold "int/" or "?qr=", which the
    // other links are told by; the profile link is checked first.
    const LINK =
      'https://beanconqueror.com/app/sanremo-you-profile/#WU1SMQEint/?qr=bean.html';

    it('opens the preview of the profile and nothing else', async () => {
      const addBeanFromServer = spyOn(service, 'addBeanFromServer');

      await service.handleDeepLink(LINK);

      expect(sanremoLinks.open).toHaveBeenCalledOnceWith(LINK);
      expect(addBeanFromServer).not.toHaveBeenCalled();
    });

    it('logs only the kind and the length of the link, not the profile', async () => {
      await service.handleDeepLink(LINK);

      const logged = JSON.stringify(uiLog.log.calls.allArgs());
      expect(logged).toContain(`sanremoProfile (${LINK.length} chars)`);
      expect(logged).not.toContain('WU1SMQ');
    });

    it('opens a profile link from a QR code the same way', async () => {
      await service.handleQRCodeLink(LINK);

      expect(sanremoLinks.open).toHaveBeenCalledOnceWith(LINK);
      expect(JSON.stringify(uiLog.log.calls.allArgs())).not.toContain('WU1SMQ');
    });
  });

  describe('the bean of a roaster code', () => {
    const BEAN = { error: null } as never;

    it('opens the loaded bean to be added', async () => {
      serverCommunicationService.getBeanInformation.and.resolveTo({
        ok: true,
        bean: BEAN,
      });
      uiBeanHelper.addScannedQRBean.and.resolveTo();

      await service.addBeanFromServer('ROASTER1');

      expect(uiAlert.showLoadingSpinner.calls.count()).toBe(1);
      expect(uiBeanHelper.addScannedQRBean.calls.allArgs()).toEqual([[BEAN]]);
      expect(uiAlert.showMessage.calls.count()).toBe(0);
    });

    it('tracks and tells when it does not load', async () => {
      serverCommunicationService.getBeanInformation.and.resolveTo({
        ok: false,
        reason: 'offline',
      });

      await service.addBeanFromServer('ROASTER1');

      expect(uiAnalytics.trackEvent.calls.allArgs()).toEqual([
        [
          IntentHandlerTracking.TITLE,
          IntentHandlerTracking.ACTIONS.IMPORT_ROASTER_BEAN,
          'ROASTER1',
        ],
        [QR_TRACKING.TITLE, QR_TRACKING.ACTIONS.SCAN_FAILED],
      ]);
      expect(uiAlert.hideLoadingSpinner.calls.any()).toBeTrue();
      expect(uiAlert.showMessage.calls.allArgs()).toEqual([
        ['QR.SERVER.ERROR_OCCURED', 'ERROR_OCCURED', undefined, true],
      ]);
    });

    it('tells when the roaster has not approved the bean yet', async () => {
      serverCommunicationService.getBeanInformation.and.resolveTo({
        ok: false,
        reason: 'notApproved',
      });

      await service.addBeanFromServer('ROASTER1');

      expect(uiAlert.showMessage.calls.allArgs()).toEqual([
        ['QR.SERVER.BEAN_NOT_APPROVED', 'ERROR_OCCURED', undefined, true],
      ]);
    });

    it('tells when the loaded bean cannot be opened', async () => {
      serverCommunicationService.getBeanInformation.and.resolveTo({
        ok: true,
        bean: BEAN,
      });
      uiBeanHelper.addScannedQRBean.and.rejectWith(new Error('map'));

      await service.addBeanFromServer('ROASTER1');

      expect(uiAnalytics.trackEvent.calls.allArgs()).toContain([
        QR_TRACKING.TITLE,
        QR_TRACKING.ACTIONS.SCAN_FAILED,
      ]);
      expect(uiAlert.showMessage.calls.count()).toBe(1);
    });
  });

  describe('links from the website and from roaster codes', () => {
    for (const link of [
      'https://beanconqueror.com/?qr=ROASTER1',
      'https://beanconqueror.com?qr=ROASTER1',
      'https://beanconqueror.com/app/bean/?qr=ROASTER1',
      'https://beanconqueror.com/app/roaster/bean.html?id=ROASTER1',
      'beanconqueror://ADD_BEAN_ONLINE?id=ROASTER1',
    ]) {
      it(`loads the roaster bean (${link})`, async () => {
        const addBeanFromServer = spyOn(
          service,
          'addBeanFromServer',
        ).and.resolveTo();

        await service.handleDeepLink(link);

        expect(addBeanFromServer.calls.allArgs()).toEqual([['ROASTER1']]);
      });
    }

    for (const link of [
      'https://beanconqueror.com/?visualizerShare=JRKJ',
      'https://beanconqueror.com/app/importvisualizer/?visualizerShare=JRKJ',
      'https://beanconqueror.com/app/visualizer/importVisualizer.html?visualizerShare=JRKJ',
      'beanconqueror://VISUALIZER_SHARE?code=JRKJ',
    ]) {
      it(`imports the visualizer shot (${link})`, async () => {
        await service.handleDeepLink(link);

        expect(
          visualizerService.importShotWithSharedCode.calls.allArgs(),
        ).toEqual([['JRKJ']]);
      });
    }
  });

  it('imports a brew handoff with a trailing slash before the query', async () => {
    await service.handleDeepLink(withTrailingSlash(url));

    expect(brewImportService.import.calls.allArgs()).toEqual([[envelope]]);
  });

  it('reports a brew handoff import failure after a decodable payload reaches import', async () => {
    brewImportService.import.and.rejectWith(new Error('Import failed'));

    await service.handleDeepLink(url);

    expect(brewImportService.import.calls.count()).toBe(1);
    expect(uiAlert.hideLoadingSpinner.calls.count()).toBeGreaterThan(0);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('removes a handoff-created bean when import fails', async () => {
    brewImportService.ensureBeanFromHandoff.and.resolveTo('bean-created');
    brewImportService.import.and.rejectWith(new Error('Import failed'));

    await service.handleDeepLink(url);

    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created'],
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('keeps a handoff-created bean when import rollback was not durable', async () => {
    brewImportService.ensureBeanFromHandoff.and.resolveTo('bean-created');
    brewImportService.import.and.rejectWith(
      new BrewImportRollbackError('brew-on-disk', false, 'bean-created'),
    );

    await service.handleDeepLink(url);

    expect(beanStorage.removeByUUID.calls.count()).toBe(0);
    expect(uiLog.error.calls.allArgs()).toContain([
      'Import brew from handoff link kept bean bean-created because imported brew brew-on-disk could not be rolled back.',
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('removes a handoff-created preparation the stuck brew does not point at', async () => {
    // An untyped envelope can resolve onto an existing preparation by name, so
    // the one this import created may be referenced by nothing. Keep what the
    // brew actually points at, not what the import happened to make.
    brewImportService.ensurePreparationFromHandoff.and.resolveTo(
      'preparation-created',
    );
    brewImportService.import.and.rejectWith(
      new BrewImportRollbackError(
        'brew-on-disk',
        false,
        'bean-imported',
        'preparation-existing',
      ),
    );

    await service.handleDeepLink(url);

    expect(preparationStorage.removeByUUID.calls.allArgs()).toEqual([
      ['preparation-created'],
    ]);
  });

  it('keeps a handoff-created preparation when import rollback was not durable', async () => {
    brewImportService.ensurePreparationFromHandoff.and.resolveTo(
      'preparation-created',
    );
    brewImportService.import.and.rejectWith(
      new BrewImportRollbackError('brew-on-disk', false, 'bean-imported'),
    );

    await service.handleDeepLink(url);

    expect(preparationStorage.removeByUUID.calls.count()).toBe(0);
    expect(uiLog.error.calls.allArgs()).toContain([
      'Import brew from handoff link kept handoff-created preparation after non-durable brew rollback: preparation-created (brew: brew-on-disk)',
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('removes a handoff-created bean when import rollback was durable', async () => {
    brewImportService.ensureBeanFromHandoff.and.resolveTo('bean-created');
    brewImportService.import.and.rejectWith(
      new BrewImportRollbackError('brew-rolled-back', true, 'bean-created'),
    );

    await service.handleDeepLink(url);

    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created'],
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('asks to create a missing preparation before importing a single brew and rolls it back on failure', async () => {
    brewImportService.ensurePreparationFromHandoff.and.resolveTo(
      'preparation-created',
    );
    brewImportService.import.and.rejectWith(new Error('Import failed'));

    await service.handleDeepLink(url);

    expect(brewImportService.ensureBeanFromHandoff.calls.allArgs()).toEqual([
      [envelope],
    ]);
    expect(
      brewImportService.ensurePreparationFromHandoff.calls.allArgs(),
    ).toEqual([[envelope]]);
    expect(preparationStorage.removeByUUID.calls.allArgs()).toEqual([
      ['preparation-created'],
    ]);
    expect(beanStorage.removeByUUID.calls.count()).toBe(0);
  });

  it('removes a handoff-created mill when the library cannot import after creating it', async () => {
    brewImportService.ensureMillFromHandoff.and.resolveTo('mill-created');
    preparationStorage.getAllEntries.and.returnValue([]);

    await service.handleDeepLink(url);

    expect(brewImportService.ensureMillFromHandoff.calls.allArgs()).toEqual([
      [envelope],
    ]);
    expect(millStorage.removeByUUID.calls.allArgs()).toEqual([
      ['mill-created'],
    ]);
    expect(brewImportService.import.calls.count()).toBe(0);
    expect(uiAlert.showLoadingSpinner.calls.count()).toBe(0);
    expect(uiAlert.presentCustomPopover).toHaveBeenCalledWith(
      'CANT_IMPORT_BREW_TITLE',
      'CANT_IMPORT_BREW_DESCRIPTION',
      'UNDERSTOOD',
    );
  });

  it('imports every brew in a well-formed batch handoff', async () => {
    const first = validEnvelope({ bean: { name: 'First coffee' } });
    const second = validEnvelope({
      bean: { name: 'Second coffee' },
      brew: { ...validEnvelope().brew, note: 'Second brew' },
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, second] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(brewImportService.ensureBeanFromHandoff.calls.count()).toBe(0);
    expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
      ['Create 2 coffees before importing?', 'Create 2 coffees?', false],
    ]);
    expect(brewImportService.createBeanFromHandoff.calls.allArgs()).toEqual([
      [first, 'exact'],
      [second, 'exact'],
    ]);
    expect(brewImportService.import.calls.allArgs()).toEqual([
      [first],
      [second],
    ]);
    expect(uiAlert.showLoadingSpinner.calls.count()).toBe(1);
    expect(uiAlert.setLoadingSpinnerMessage.calls.allArgs()).toEqual([
      ['Importing 1 of 2'],
      ['Importing 2 of 2'],
    ]);
    expect(uiAlert.hideLoadingSpinner.calls.count()).toBe(1);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'Imported 2 of 2 brews',
      undefined,
      undefined,
      false,
    ]);
    expect(beanStorage.removeByUUID.calls.count()).toBe(0);
  });

  it('asks to create the beans in the plural form of the language', async () => {
    translate.getCurrentLang.and.returnValue('ru');
    const envelopes = [1, 2, 3, 4, 5].map((index) =>
      validEnvelope({ bean: { name: `Coffee ${index}` } }),
    );

    await service.handleDeepLink(
      batchHandoffUrl(await gzipBase64Url({ v: 1, brews: envelopes })),
    );

    const asked = translate.instant.calls.allArgs();
    expect(asked).toContain([
      'BREW_IMPORT_CREATE_BEANS_TITLE_MANY',
      { count: 5 },
    ]);
    expect(asked).toContain([
      'BREW_IMPORT_BATCH_RESULT_MANY',
      { imported: 5, count: 5 },
    ]);
  });

  it('creates and links a distinct batch bean whose name would otherwise widen onto an existing coffee', async () => {
    const createdByName = new Map<string, string>();
    const importedBeans: string[] = [];
    const natural = validEnvelope({
      bean: { name: 'Any coffee Natural' },
      brew: { ...validEnvelope().brew, note: 'Natural brew' },
    });
    const second = validEnvelope({
      bean: { name: 'Second coffee' },
      brew: { ...validEnvelope().brew, note: 'Second brew' },
    });
    brewImportService.canCreateBeanFromHandoff.and.callFake(
      (_candidate: IHandoffEnvelope, nameMatch?: 'single' | 'exact') =>
        nameMatch === 'exact',
    );
    brewImportService.createBeanFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope, nameMatch?: 'single' | 'exact') => {
        if (nameMatch !== 'exact') {
          return Promise.resolve(undefined);
        }
        const name = candidate.bean?.name ?? '';
        const uuid =
          name === 'Any coffee Natural' ? 'bean-any-natural' : 'bean-second';
        createdByName.set(name, uuid);
        return Promise.resolve(uuid);
      },
    );
    brewImportService.import.and.callFake((candidate: IHandoffEnvelope) => {
      const uuid = createdByName.get(candidate.bean?.name ?? '') ?? 'bean-any';
      importedBeans.push(uuid ?? 'missing');
      return Promise.resolve(importResult(uuid ?? 'missing'));
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [natural, second] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
      ['Create 2 coffees before importing?', 'Create 2 coffees?', false],
    ]);
    expect(brewImportService.canCreateBeanFromHandoff.calls.allArgs()).toEqual([
      [natural, 'exact'],
      [second, 'exact'],
    ]);
    expect(brewImportService.createBeanFromHandoff.calls.allArgs()).toEqual([
      [natural, 'exact'],
      [second, 'exact'],
    ]);
    expect(importedBeans).toEqual(['bean-any-natural', 'bean-second']);
    expect(beanStorage.removeByUUID.calls.count()).toBe(0);
  });

  it('creates and links a single distinct batch bean whose name would otherwise widen onto an existing coffee', async () => {
    const createdByName = new Map<string, string>();
    const importedBeans: string[] = [];
    const natural = validEnvelope({
      bean: { name: 'Any coffee Natural' },
      brew: { ...validEnvelope().brew, note: 'Natural brew' },
    });
    brewImportService.canCreateBeanFromHandoff.and.callFake(
      (_candidate: IHandoffEnvelope, nameMatch?: 'single' | 'exact') =>
        nameMatch === 'exact',
    );
    brewImportService.ensureBeanFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope, nameMatch?: 'single' | 'exact') => {
        if (nameMatch !== 'exact') {
          return Promise.resolve(undefined);
        }
        const uuid = 'bean-any-natural';
        createdByName.set(candidate.bean?.name ?? '', uuid);
        return Promise.resolve(uuid);
      },
    );
    brewImportService.import.and.callFake((candidate: IHandoffEnvelope) => {
      const uuid = createdByName.get(candidate.bean?.name ?? '') ?? 'bean-any';
      importedBeans.push(uuid);
      return Promise.resolve(importResult(uuid));
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [natural] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(brewImportService.canCreateBeanFromHandoff.calls.allArgs()).toEqual([
      [natural, 'exact'],
    ]);
    expect(
      (brewImportService.ensureBeanFromHandoff as jasmine.Spy).calls.allArgs(),
    ).toEqual([[natural, 'exact']]);
    expect(brewImportService.createBeanFromHandoff.calls.count()).toBe(0);
    expect(importedBeans).toEqual(['bean-any-natural']);
    expect(beanStorage.removeByUUID.calls.count()).toBe(0);
  });

  it('does not create a batch bean when the incoming name exactly matches an existing coffee', async () => {
    const exact = validEnvelope({
      bean: { name: 'Any coffee' },
      brew: { ...validEnvelope().brew, note: 'Existing brew' },
    });
    brewImportService.canCreateBeanFromHandoff.and.returnValue(false);
    brewImportService.import.and.resolveTo(importResult('bean-any'));
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [exact] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(brewImportService.canCreateBeanFromHandoff.calls.allArgs()).toEqual([
      [exact, 'exact'],
    ]);
    expect(brewImportService.ensureBeanFromHandoff.calls.count()).toBe(0);
    expect(brewImportService.createBeanFromHandoff.calls.count()).toBe(0);
    expect(brewImportService.import.calls.allArgs()).toEqual([[exact]]);
    expect(beanStorage.removeByUUID.calls.count()).toBe(0);
  });

  it('falls back safely when the user declines creating a distinct batch bean that only widens onto an existing coffee', async () => {
    uiAlert.showConfirm.and.resolveTo('NO');
    const natural = validEnvelope({
      bean: { name: 'Any coffee Natural' },
      brew: { ...validEnvelope().brew, note: 'Natural brew' },
    });
    brewImportService.canCreateBeanFromHandoff.and.callFake(
      (_candidate: IHandoffEnvelope, nameMatch?: 'single' | 'exact') =>
        nameMatch === 'exact',
    );
    brewImportService.ensureBeanFromHandoff.and.resolveTo(undefined);
    brewImportService.import.and.resolveTo(importResult('bean-any'));
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [natural] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(brewImportService.canCreateBeanFromHandoff.calls.allArgs()).toEqual([
      [natural, 'exact'],
    ]);
    expect(
      (brewImportService.ensureBeanFromHandoff as jasmine.Spy).calls.allArgs(),
    ).toEqual([[natural, 'exact']]);
    expect(brewImportService.createBeanFromHandoff.calls.count()).toBe(0);
    expect(brewImportService.import.calls.allArgs()).toEqual([[natural]]);
    expect(beanStorage.removeByUUID.calls.count()).toBe(0);
  });

  it('routes an ADD_BREWS URL away from the single brew handoff handler', async () => {
    const singleHandler = spyOn(
      service as unknown as {
        addBrewFromHandoff: (_url: string) => Promise<void>;
      },
      'addBrewFromHandoff',
    ).and.callThrough();
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [envelope] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(singleHandler).not.toHaveBeenCalled();
    expect(brewImportService.import.calls.allArgs()).toEqual([[envelope]]);
  });

  it('imports a batch handoff with a trailing slash before the query', async () => {
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [envelope] }),
    );

    await service.handleDeepLink(withTrailingSlash(batchUrl));

    expect(brewImportService.import.calls.allArgs()).toEqual([[envelope]]);
  });

  it('asks once for the same bean across several batch brews', async () => {
    const first = validEnvelope({
      bean: { name: 'Same Pod', origin: 'Ethiopia' },
    });
    const second = validEnvelope({
      bean: { name: ' same pod ', origin: 'Ethiopia' },
      brew: { ...validEnvelope().brew, note: 'Same pod again' },
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, second] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(
      (brewImportService.ensureBeanFromHandoff as jasmine.Spy).calls.allArgs(),
    ).toEqual([[first, 'exact']]);
    expect(uiAlert.showConfirm.calls.count()).toBe(0);
    expect(brewImportService.import.calls.count()).toBe(2);
  });

  it('chooses a creatable envelope after grouping batch brews by bean name', async () => {
    brewImportService.canCreateBeanFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => candidate.bean?.origin !== undefined,
    );
    const nameOnly = validEnvelope({
      bean: { name: 'Same Pod' },
    });
    const withMetadata = validEnvelope({
      bean: { name: 'Same Pod', origin: 'Ethiopia' },
      brew: { ...validEnvelope().brew, note: 'Same pod with metadata' },
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [nameOnly, withMetadata] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(
      (brewImportService.ensureBeanFromHandoff as jasmine.Spy).calls.allArgs(),
    ).toEqual([[withMetadata, 'exact']]);
    expect(uiAlert.showConfirm.calls.count()).toBe(0);
    expect(brewImportService.import.calls.allArgs()).toEqual([
      [nameOnly],
      [withMetadata],
    ]);
  });

  it('asks once for several new batch beans and creates none when declined', async () => {
    uiAlert.showConfirm.and.resolveTo('NO');
    const first = validEnvelope({ bean: { name: 'First coffee' } });
    const second = validEnvelope({
      bean: { name: 'Second coffee' },
      brew: { ...validEnvelope().brew, note: 'Second brew' },
    });
    const third = validEnvelope({
      bean: { name: 'Third coffee' },
      brew: { ...validEnvelope().brew, note: 'Third brew' },
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, second, third] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
      ['Create 3 coffees before importing?', 'Create 3 coffees?', false],
    ]);
    expect(brewImportService.ensureBeanFromHandoff.calls.count()).toBe(0);
    expect(brewImportService.createBeanFromHandoff.calls.count()).toBe(0);
    expect(brewImportService.import.calls.count()).toBe(3);
  });

  it('asks once for the same missing preparation type across several batch brews', async () => {
    brewImportService.canCreatePreparationFromHandoff.and.returnValue(true);
    brewImportService.ensurePreparationFromHandoff.and.resolveTo(
      'preparation-created',
    );
    brewImportService.import.and.resolveTo({
      ...importResult('bean-imported'),
      brew: {
        ...importResult('bean-imported').brew,
        method_of_preparation: 'preparation-created',
      } as IBrewImportResult['brew'],
    });
    const first = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        preparationMethod: 'xBloom Studio',
        preparationType: PREPARATION_TYPES.XBLOOM,
      },
    });
    const second = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        preparationMethod: 'xBloom Studio',
        preparationType: PREPARATION_TYPES.XBLOOM,
        note: 'Second xBloom brew',
      },
    });
    const third = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        preparationMethod: 'xBloom Studio',
        preparationType: PREPARATION_TYPES.XBLOOM,
        note: 'Third xBloom brew',
      },
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, second, third] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(
      brewImportService.ensurePreparationFromHandoff.calls.allArgs(),
    ).toEqual([[first]]);
    expect(
      brewImportService.createPreparationFromHandoff.calls.allArgs(),
    ).toEqual([]);
    expect(brewImportService.import.calls.allArgs()).toEqual([
      [first],
      [second],
      [third],
    ]);
    expect(preparationStorage.removeByUUID.calls.count()).toBe(0);
  });

  it('asks once per distinct missing grinder name across a batch', async () => {
    const createdByName = new Map<string, string>();
    const normalizedMillName = (candidate: IHandoffEnvelope): string =>
      (candidate.brew.grinderName ?? '')
        .normalize('NFC')
        .trim()
        .toLocaleLowerCase();
    brewImportService.canCreateBeanFromHandoff.and.returnValue(false);
    brewImportService.canCreateMillFromHandoff.and.returnValue(true);
    brewImportService.createMillFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        const uuid =
          normalizedMillName(candidate) === 'first grinder'
            ? 'mill-created-first'
            : 'mill-created-second';
        createdByName.set(normalizedMillName(candidate), uuid);
        return Promise.resolve(uuid);
      },
    );
    brewImportService.import.and.callFake((candidate: IHandoffEnvelope) =>
      Promise.resolve({
        ...importResult('bean-imported'),
        brew: {
          ...importResult('bean-imported').brew,
          mill: createdByName.get(normalizedMillName(candidate)) ?? '',
        } as IBrewImportResult['brew'],
      }),
    );
    const first = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        grinderName: 'First grinder',
        note: 'First brew',
      },
    });
    const sameFirst = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        grinderName: ' first grinder ',
        note: 'Same grinder again',
      },
    });
    const second = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        grinderName: 'Second grinder',
        note: 'Second grinder brew',
      },
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, sameFirst, second] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
      ['Create 2 grinders before importing?', 'Create 2 grinders?', false],
    ]);
    expect(brewImportService.ensureMillFromHandoff.calls.count()).toBe(0);
    expect(brewImportService.createMillFromHandoff.calls.allArgs()).toEqual([
      [first],
      [second],
    ]);
    expect(brewImportService.import.calls.allArgs()).toEqual([
      [first],
      [sameFirst],
      [second],
    ]);
    expect(millStorage.removeByUUID.calls.count()).toBe(0);
  });

  it('asks separately for distinct missing preparation types and keeps safe fallbacks when declined', async () => {
    brewImportService.canCreatePreparationFromHandoff.and.returnValue(true);
    brewImportService.ensurePreparationFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.brew.preparationType === PREPARATION_TYPES.XBLOOM) {
          return Promise.resolve('preparation-created-xbloom');
        }
        return Promise.resolve(undefined);
      },
    );
    brewImportService.import.and.callFake((candidate: IHandoffEnvelope) =>
      Promise.resolve({
        ...importResult('bean-imported'),
        brew: {
          ...importResult('bean-imported').brew,
          method_of_preparation:
            candidate.brew.preparationType === PREPARATION_TYPES.XBLOOM
              ? 'preparation-created-xbloom'
              : 'preparation-existing-v60',
        } as IBrewImportResult['brew'],
      }),
    );
    const xBloom = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        preparationMethod: 'xBloom Studio',
        preparationType: PREPARATION_TYPES.XBLOOM,
        note: 'xBloom',
      },
    });
    const v60 = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        preparationMethod: 'V60',
        preparationType: PREPARATION_TYPES.V60,
        note: 'V60',
      },
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [xBloom, v60] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(
      brewImportService.ensurePreparationFromHandoff.calls.allArgs(),
    ).toEqual([[xBloom], [v60]]);
    expect(
      brewImportService.createPreparationFromHandoff.calls.allArgs(),
    ).toEqual([]);
    expect(brewImportService.import.calls.allArgs()).toEqual([[xBloom], [v60]]);
    expect(preparationStorage.removeByUUID.calls.count()).toBe(0);
  });

  it('reports a non-durable rollback after a later batch preparation creation fails', async () => {
    brewImportService.canCreatePreparationFromHandoff.and.returnValue(true);
    brewImportService.ensurePreparationFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.brew.preparationType === PREPARATION_TYPES.XBLOOM) {
          return Promise.resolve('preparation-created-xbloom');
        }
        return Promise.reject(new Error('Creation failed'));
      },
    );
    preparationStorage.removeByUUID.and.resolveTo(false);
    const xBloom = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        preparationMethod: 'xBloom Studio',
        preparationType: PREPARATION_TYPES.XBLOOM,
      },
    });
    const v60 = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        preparationMethod: 'V60',
        preparationType: PREPARATION_TYPES.V60,
        note: 'V60',
      },
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [xBloom, v60] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(preparationStorage.removeByUUID.calls.allArgs()).toEqual([
      ['preparation-created-xbloom'],
      ['preparation-created-xbloom'],
    ]);
    expect(uiLog.error.calls.allArgs()).toContain([
      'Import brews from handoff link cleanup incomplete; some handoff-created preparations may remain on disk.',
    ]);
    expect(brewImportService.import.calls.count()).toBe(0);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('does not report cleanup incomplete when a failed batch preparation creation is rolled back durably', async () => {
    brewImportService.canCreatePreparationFromHandoff.and.returnValue(true);
    brewImportService.ensurePreparationFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.brew.preparationType === PREPARATION_TYPES.XBLOOM) {
          return Promise.resolve('preparation-created-xbloom');
        }
        return Promise.reject(new Error('Creation failed'));
      },
    );
    const xBloom = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        preparationMethod: 'xBloom Studio',
        preparationType: PREPARATION_TYPES.XBLOOM,
      },
    });
    const v60 = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        preparationMethod: 'V60',
        preparationType: PREPARATION_TYPES.V60,
        note: 'V60',
      },
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [xBloom, v60] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(preparationStorage.removeByUUID.calls.allArgs()).toEqual([
      ['preparation-created-xbloom'],
    ]);
    expect(uiLog.error.calls.allArgs()).not.toContain([
      'Import brews from handoff link cleanup incomplete; some handoff-created preparations may remain on disk.',
    ]);
    expect(brewImportService.import.calls.count()).toBe(0);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('imports a batch after creating distinct missing preparations', async () => {
    brewImportService.canCreatePreparationFromHandoff.and.returnValue(true);
    brewImportService.ensurePreparationFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.brew.preparationType === PREPARATION_TYPES.XBLOOM) {
          return Promise.resolve('preparation-created-xbloom');
        }
        return Promise.resolve('preparation-created-v60');
      },
    );
    brewImportService.import.and.callFake((candidate: IHandoffEnvelope) =>
      Promise.resolve({
        ...importResult('bean-imported'),
        brew: {
          ...importResult('bean-imported').brew,
          method_of_preparation:
            candidate.brew.preparationType === PREPARATION_TYPES.XBLOOM
              ? 'preparation-created-xbloom'
              : 'preparation-created-v60',
        } as IBrewImportResult['brew'],
      }),
    );
    const xBloom = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        preparationMethod: 'xBloom Studio',
        preparationType: PREPARATION_TYPES.XBLOOM,
      },
    });
    const v60 = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        preparationMethod: 'V60',
        preparationType: PREPARATION_TYPES.V60,
        note: 'V60',
      },
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [xBloom, v60] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(
      brewImportService.ensurePreparationFromHandoff.calls.allArgs(),
    ).toEqual([[xBloom], [v60]]);
    expect(brewImportService.import.calls.allArgs()).toEqual([[xBloom], [v60]]);
    expect(preparationStorage.removeByUUID.calls.count()).toBe(0);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'Imported 2 of 2 brews',
      undefined,
      undefined,
      false,
    ]);
  });

  it('rolls back beans created before a later batch bean creation fails', async () => {
    const first = validEnvelope({ bean: { name: 'First coffee' } });
    const second = validEnvelope({
      bean: { name: 'Second coffee' },
      brew: { ...validEnvelope().brew, note: 'Second brew' },
    });
    const third = validEnvelope({
      bean: { name: 'Third coffee' },
      brew: { ...validEnvelope().brew, note: 'Third brew' },
    });
    brewImportService.createBeanFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.bean?.name === 'First coffee') {
          return Promise.resolve('bean-created-first');
        }
        if (candidate.bean?.name === 'Second coffee') {
          return Promise.reject(new Error('Creation failed'));
        }
        return Promise.resolve('bean-created-third');
      },
    );
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, second, third] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(brewImportService.createBeanFromHandoff.calls.allArgs()).toEqual([
      [first, 'exact'],
      [second, 'exact'],
    ]);
    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created-first'],
    ]);
    expect(brewImportService.import.calls.count()).toBe(0);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('reports a non-durable rollback after a later batch bean creation fails', async () => {
    const first = validEnvelope({ bean: { name: 'First coffee' } });
    const second = validEnvelope({
      bean: { name: 'Second coffee' },
      brew: { ...validEnvelope().brew, note: 'Second brew' },
    });
    brewImportService.createBeanFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.bean?.name === 'First coffee') {
          return Promise.resolve('bean-created-first');
        }
        return Promise.reject(new Error('Creation failed'));
      },
    );
    beanStorage.removeByUUID.and.resolveTo(false);
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, second] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created-first'],
      ['bean-created-first'],
    ]);
    expect(uiLog.error.calls.allArgs()).toContain([
      'Import brew from handoff link failed to roll back bean: bean-created-first',
    ]);
    expect(uiLog.error.calls.allArgs()).toContain([
      'Import brews from handoff link cleanup incomplete; some handoff-created coffees may remain on disk.',
    ]);
    expect(brewImportService.import.calls.count()).toBe(0);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('does not report cleanup incomplete when a failed batch bean creation is rolled back durably', async () => {
    const first = validEnvelope({ bean: { name: 'First coffee' } });
    const second = validEnvelope({
      bean: { name: 'Second coffee' },
      brew: { ...validEnvelope().brew, note: 'Second brew' },
    });
    brewImportService.createBeanFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.bean?.name === 'First coffee') {
          return Promise.resolve('bean-created-first');
        }
        return Promise.reject(new Error('Creation failed'));
      },
    );
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, second] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created-first'],
    ]);
    expect(uiLog.error.calls.allArgs()).not.toContain([
      'Import brews from handoff link cleanup incomplete; some handoff-created coffees may remain on disk.',
    ]);
    expect(brewImportService.import.calls.count()).toBe(0);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('rolls back batch-created beans when showing the import spinner fails', async () => {
    const first = validEnvelope({ bean: { name: 'First coffee' } });
    const second = validEnvelope({
      bean: { name: 'Second coffee' },
      brew: { ...validEnvelope().brew, note: 'Second brew' },
    });
    brewImportService.createBeanFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.bean?.name === 'First coffee') {
          return Promise.resolve('bean-created-first');
        }
        if (candidate.bean?.name === 'Second coffee') {
          return Promise.resolve('bean-created-second');
        }
        return Promise.resolve(undefined);
      },
    );
    uiAlert.showLoadingSpinner.and.rejectWith(new Error('Spinner failed'));
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, second] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created-first'],
      ['bean-created-second'],
    ]);
    expect(brewImportService.import.calls.count()).toBe(0);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('removes all batch-created beans when the library cannot import after creating them', async () => {
    const first = validEnvelope({ bean: { name: 'First coffee' } });
    const second = validEnvelope({
      bean: { name: 'Second coffee' },
      brew: { ...validEnvelope().brew, note: 'Second brew' },
    });
    const third = validEnvelope({
      bean: { name: 'Third coffee' },
      brew: { ...validEnvelope().brew, note: 'Third brew' },
    });
    brewImportService.createBeanFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.bean?.name === 'First coffee') {
          return Promise.resolve('bean-created-first');
        }
        if (candidate.bean?.name === 'Second coffee') {
          return Promise.resolve('bean-created-second');
        }
        if (candidate.bean?.name === 'Third coffee') {
          return Promise.resolve('bean-created-third');
        }
        return Promise.resolve(undefined);
      },
    );
    preparationStorage.getAllEntries.and.returnValue([]);
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, second, third] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(brewImportService.createBeanFromHandoff.calls.allArgs()).toEqual([
      [first, 'exact'],
      [second, 'exact'],
      [third, 'exact'],
    ]);
    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created-first'],
      ['bean-created-second'],
      ['bean-created-third'],
    ]);
    expect(brewImportService.import.calls.count()).toBe(0);
    expect(uiAlert.showLoadingSpinner.calls.count()).toBe(0);
    expect(uiAlert.presentCustomPopover).toHaveBeenCalledWith(
      'CANT_IMPORT_BREW_TITLE',
      'CANT_IMPORT_BREW_DESCRIPTION',
      'UNDERSTOOD',
    );
    expect(uiAlert.showMessage.calls.allArgs()).not.toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('imports batch survivors and reports the imported count after a partial failure', async () => {
    const first = validEnvelope({
      brew: { ...validEnvelope().brew, note: 'One' },
    });
    const second = validEnvelope({
      brew: { ...validEnvelope().brew, note: 'Two' },
    });
    const third = validEnvelope({
      brew: { ...validEnvelope().brew, note: 'Three' },
    });
    brewImportService.import.and.callFake((candidate: IHandoffEnvelope) => {
      if (candidate.brew.note === 'Two') {
        return Promise.reject(new Error('Import failed'));
      }
      return Promise.resolve(importResult('bean-imported'));
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, second, third] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(brewImportService.import.calls.allArgs()).toEqual([
      [first],
      [second],
      [third],
    ]);
    expect(uiAlert.hideLoadingSpinner.calls.count()).toBe(1);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'Imported 2 of 3 brews',
      undefined,
      undefined,
      false,
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).not.toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('leaves a handoff-created bean when import rollback could not remove its brew', async () => {
    brewImportService.ensureBeanFromHandoff.and.resolveTo('bean-created');
    brewImportService.import.and.rejectWith(
      new BrewImportRollbackError('brew-created', false, 'bean-created'),
    );

    await service.handleDeepLink(url);

    expect(beanStorage.removeByUUID.calls.count()).toBe(0);
    expect(uiLog.error.calls.allArgs()).toContain([
      'Import brew from handoff link kept bean bean-created because imported brew brew-created could not be rolled back.',
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('removes a handoff-created bean when a failed rollback kept a brew linked to a different bean', async () => {
    brewImportService.ensureBeanFromHandoff.and.resolveTo('bean-created');
    brewImportService.import.and.rejectWith(
      new BrewImportRollbackError('brew-created', false, 'bean-existing'),
    );

    await service.handleDeepLink(url);

    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created'],
    ]);
  });

  it('leaves a handoff-created bean when a failed rollback did not report the brew bean link', async () => {
    brewImportService.ensureBeanFromHandoff.and.resolveTo('bean-created');
    const rollbackError = new BrewImportRollbackError(
      'brew-created',
      false,
      'bean-created',
    ) as BrewImportRollbackError & { beanUuid?: string };
    delete rollbackError.beanUuid;
    brewImportService.import.and.rejectWith(rollbackError);

    await service.handleDeepLink(url);

    expect(beanStorage.removeByUUID.calls.count()).toBe(0);
    expect(uiLog.error.calls.allArgs()).toContain([
      'Import brew from handoff link kept bean bean-created because imported brew brew-created could not be rolled back.',
    ]);
  });

  it('removes a handoff-created bean when import rolled its brew back durably', async () => {
    brewImportService.ensureBeanFromHandoff.and.resolveTo('bean-created');
    brewImportService.import.and.rejectWith(
      new BrewImportRollbackError('brew-created', true, 'bean-created'),
    );

    await service.handleDeepLink(url);

    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created'],
    ]);
  });

  it('logs a failed rollback delete without replacing the import failure', async () => {
    brewImportService.ensureBeanFromHandoff.and.resolveTo('bean-created');
    brewImportService.import.and.rejectWith(new Error('Import failed'));
    beanStorage.removeByUUID.and.resolveTo(false);

    await service.handleDeepLink(url);

    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created'],
    ]);
    expect(uiLog.error.calls.allArgs()).toContain([
      'Import brew from handoff link failed to roll back bean: bean-created',
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('removes all batch-created beans when every import fails', async () => {
    const first = validEnvelope({ bean: { name: 'First coffee' } });
    const second = validEnvelope({
      bean: { name: 'Second coffee' },
      brew: { ...validEnvelope().brew, note: 'Second brew' },
    });
    brewImportService.createBeanFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.bean?.name === 'First coffee') {
          return Promise.resolve('bean-created-first');
        }
        if (candidate.bean?.name === 'Second coffee') {
          return Promise.resolve('bean-created-second');
        }
        return Promise.resolve(undefined);
      },
    );
    brewImportService.import.and.rejectWith(new Error('Import failed'));
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, second] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created-first'],
      ['bean-created-second'],
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('removes only batch-created beans that no successful import references', async () => {
    const first = validEnvelope({ bean: { name: 'First coffee' } });
    const second = validEnvelope({
      bean: { name: 'Second coffee' },
      brew: { ...validEnvelope().brew, note: 'Second brew' },
    });
    brewImportService.createBeanFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.bean?.name === 'First coffee') {
          return Promise.resolve('bean-created-first');
        }
        if (candidate.bean?.name === 'Second coffee') {
          return Promise.resolve('bean-created-second');
        }
        return Promise.resolve(undefined);
      },
    );
    brewImportService.import.and.callFake((candidate: IHandoffEnvelope) => {
      if (candidate.brew.note === 'Second brew') {
        return Promise.reject(new Error('Import failed'));
      }
      return Promise.resolve(importResult('bean-created-first'));
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, second] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created-second'],
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'Imported 1 of 2 brews',
      undefined,
      undefined,
      false,
    ]);
  });

  it('keeps the linked batch-created bean after a non-durable rollback when the envelope has no bean', async () => {
    const createdBean = validEnvelope({
      bean: { name: 'Created coffee' },
      brew: { ...validEnvelope().brew, note: 'Creates coffee' },
    });
    const defaultBeanBrew = validEnvelope({
      bean: undefined,
      brew: { ...validEnvelope().brew, note: 'Uses default coffee' },
    });
    brewImportService.ensureBeanFromHandoff.and.resolveTo(
      'bean-created-default',
    );
    brewImportService.import.and.callFake((candidate: IHandoffEnvelope) => {
      if (candidate.brew.note === 'Uses default coffee') {
        return Promise.reject(
          new BrewImportRollbackError(
            'brew-on-disk',
            false,
            'bean-created-default',
          ),
        );
      }
      return Promise.reject(new Error('Import failed'));
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [createdBean, defaultBeanBrew] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(beanStorage.removeByUUID.calls.count()).toBe(0);
    expect(uiLog.error.calls.allArgs()).toContain([
      'Import brew from batch handoff link kept handoff-created bean after non-durable brew rollback: bean-created-default (brew: brew-on-disk)',
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('keeps the beanUuid-linked batch-created bean after a non-durable rollback when the incoming name matches another created bean', async () => {
    const first = validEnvelope({
      bean: { name: 'First coffee' },
      brew: { ...validEnvelope().brew, note: 'One' },
    });
    const linked = validEnvelope({
      bean: { name: 'Linked coffee' },
      brew: { ...validEnvelope().brew, note: 'Two' },
    });
    const ambiguous = validEnvelope({
      bean: { name: 'First coffee' },
      brew: { ...validEnvelope().brew, note: 'Three' },
    });
    brewImportService.createBeanFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.bean?.name === 'First coffee') {
          return Promise.resolve('bean-created-first');
        }
        if (candidate.bean?.name === 'Linked coffee') {
          return Promise.resolve('bean-created-linked');
        }
        return Promise.resolve(undefined);
      },
    );
    brewImportService.import.and.callFake((candidate: IHandoffEnvelope) => {
      if (candidate.brew.note === 'Three') {
        return Promise.reject(
          new BrewImportRollbackError(
            'brew-on-disk',
            false,
            'bean-created-linked',
          ),
        );
      }
      return Promise.reject(new Error('Import failed'));
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, linked, ambiguous] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created-first'],
    ]);
    expect(uiLog.error.calls.allArgs()).toContain([
      'Import brew from batch handoff link kept handoff-created bean after non-durable brew rollback: bean-created-linked (brew: brew-on-disk)',
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('keeps a batch-created bean after a non-durable import rollback and removes other unretained beans', async () => {
    const first = validEnvelope({
      bean: { name: 'First coffee' },
      brew: { ...validEnvelope().brew, note: 'One' },
    });
    const second = validEnvelope({
      bean: { name: 'Second coffee' },
      brew: { ...validEnvelope().brew, note: 'Two' },
    });
    const third = validEnvelope({
      bean: { name: 'Third coffee' },
      brew: { ...validEnvelope().brew, note: 'Three' },
    });
    brewImportService.createBeanFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.bean?.name === 'First coffee') {
          return Promise.resolve('bean-created-first');
        }
        if (candidate.bean?.name === 'Second coffee') {
          return Promise.resolve('bean-created-second');
        }
        if (candidate.bean?.name === 'Third coffee') {
          return Promise.resolve('bean-created-third');
        }
        return Promise.resolve(undefined);
      },
    );
    brewImportService.import.and.callFake((candidate: IHandoffEnvelope) => {
      if (candidate.brew.note === 'One') {
        return Promise.resolve(importResult('bean-created-first'));
      }
      if (candidate.brew.note === 'Two') {
        return Promise.reject(
          new BrewImportRollbackError(
            'brew-on-disk',
            false,
            'bean-created-second',
          ),
        );
      }
      return Promise.reject(new Error('Import failed'));
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, second, third] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created-third'],
    ]);
    expect(uiLog.error.calls.allArgs()).toContain([
      'Import brew from batch handoff link kept handoff-created bean after non-durable brew rollback: bean-created-second (brew: brew-on-disk)',
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'Imported 1 of 3 brews',
      undefined,
      undefined,
      false,
    ]);
  });

  it('logs incomplete batch cleanup when deleting an unretained created bean is not durable', async () => {
    const first = validEnvelope({ bean: { name: 'First coffee' } });
    const second = validEnvelope({
      bean: { name: 'Second coffee' },
      brew: { ...validEnvelope().brew, note: 'Second brew' },
    });
    brewImportService.createBeanFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.bean?.name === 'First coffee') {
          return Promise.resolve('bean-created-first');
        }
        if (candidate.bean?.name === 'Second coffee') {
          return Promise.resolve('bean-created-second');
        }
        return Promise.resolve(undefined);
      },
    );
    brewImportService.import.and.callFake((candidate: IHandoffEnvelope) => {
      if (candidate.brew.note === 'Second brew') {
        return Promise.reject(new Error('Import failed'));
      }
      return Promise.resolve(importResult('bean-created-first'));
    });
    beanStorage.removeByUUID.and.resolveTo(false);
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [first, second] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(beanStorage.removeByUUID.calls.allArgs()).toEqual([
      ['bean-created-second'],
    ]);
    expect(uiLog.error.calls.allArgs()).toContain([
      'Import brew from handoff link failed to roll back bean: bean-created-second',
    ]);
    expect(uiLog.error.calls.allArgs()).toContain([
      'Import brews from handoff link cleanup incomplete; some handoff-created coffees may remain on disk.',
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'Imported 1 of 2 brews',
      undefined,
      undefined,
      false,
    ]);
  });

  it('keeps a name-fallback preparation created for another batch entry', async () => {
    brewImportService.canCreateBeanFromHandoff.and.returnValue(false);
    brewImportService.canCreatePreparationFromHandoff.and.returnValue(true);
    const typed = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        preparationMethod: 'xBloom Studio',
        preparationType: PREPARATION_TYPES.XBLOOM,
        note: 'Typed',
      },
    });
    const untyped = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        preparationMethod: 'xBloom Studio',
        note: 'Untyped',
      },
    });
    delete untyped.brew.preparationType;
    brewImportService.ensurePreparationFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.brew.preparationType === PREPARATION_TYPES.XBLOOM) {
          return Promise.resolve('preparation-created-xbloom');
        }
        return Promise.resolve(undefined);
      },
    );
    brewImportService.import.and.callFake((candidate: IHandoffEnvelope) => {
      if (candidate.brew.note === 'Untyped') {
        return Promise.reject(
          new BrewImportRollbackError(
            'brew-on-disk',
            false,
            'bean-imported',
            'preparation-created-xbloom',
          ),
        );
      }
      return Promise.reject(new Error('Import failed'));
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [typed, untyped] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(preparationStorage.removeByUUID).not.toHaveBeenCalled();
    expect(uiLog.error.calls.allArgs()).toContain([
      'Import brew from batch handoff link kept handoff-created preparation after non-durable brew rollback: preparation-created-xbloom (brew: brew-on-disk)',
    ]);
  });

  it('keeps a batch-created preparation after a non-durable import rollback and removes other unretained preparations', async () => {
    brewImportService.canCreateBeanFromHandoff.and.returnValue(false);
    brewImportService.canCreatePreparationFromHandoff.and.returnValue(true);
    const xBloom = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        preparationMethod: 'xBloom Studio',
        preparationType: PREPARATION_TYPES.XBLOOM,
        note: 'xBloom',
      },
    });
    const v60 = validEnvelope({
      brew: {
        ...validEnvelope().brew,
        preparationMethod: 'V60',
        preparationType: PREPARATION_TYPES.V60,
        note: 'V60',
      },
    });
    brewImportService.ensurePreparationFromHandoff.and.callFake(
      (candidate: IHandoffEnvelope) => {
        if (candidate.brew.preparationType === PREPARATION_TYPES.XBLOOM) {
          return Promise.resolve('preparation-created-xbloom');
        }
        if (candidate.brew.preparationType === PREPARATION_TYPES.V60) {
          return Promise.resolve('preparation-created-v60');
        }
        return Promise.resolve(undefined);
      },
    );
    brewImportService.import.and.callFake((candidate: IHandoffEnvelope) => {
      if (candidate.brew.note === 'xBloom') {
        return Promise.reject(
          new BrewImportRollbackError('brew-on-disk', false, 'bean-imported'),
        );
      }
      return Promise.reject(new Error('Import failed'));
    });
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [xBloom, v60] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(preparationStorage.removeByUUID.calls.allArgs()).toEqual([
      ['preparation-created-v60'],
    ]);
    expect(uiLog.error.calls.allArgs()).toContain([
      'Import brew from batch handoff link kept handoff-created preparation after non-durable brew rollback: preparation-created-xbloom (brew: brew-on-disk)',
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  it('does not remove an existing matched bean when import fails', async () => {
    brewImportService.ensureBeanFromHandoff.and.resolveTo(undefined);
    brewImportService.import.and.rejectWith(new Error('Import failed'));

    await service.handleDeepLink(url);

    expect(beanStorage.removeByUUID.calls.count()).toBe(0);
    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });
  it('reports the existing failure message when every batch brew fails', async () => {
    brewImportService.import.and.rejectWith(new Error('Import failed'));
    const batchUrl = batchHandoffUrl(
      await gzipBase64Url({ v: 1, brews: [envelope] }),
    );

    await service.handleDeepLink(batchUrl);

    expect(uiAlert.showMessage.calls.allArgs()).toContain([
      'BREW_IMPORT_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    ]);
  });

  describe('internal bean links', () => {
    const notFound: [string, string, undefined, boolean] = [
      'BEAN_CODE_NOT_FOUND_DESCRIPTION',
      'BEAN_CODE_NOT_FOUND_TITLE',
      undefined,
      true,
    ];

    beforeEach(() => {
      beanStorage.getAllEntries.and.returnValue([
        { internal_share_code: '3E95E1' },
      ] as never);
      uiBeanHelper.detailBeanByInternalShareCode.and.resolveTo();
    });

    for (const link of [
      'https://beanconqueror.com/app/nfc/#3E95E1/DETAIL',
      'beanconqueror://int/bean/3E95E1/DETAIL',
      'beanconqueror://int/bean/3E95E1/DETAIL\u0000',
    ]) {
      it(`opens the bean of ${JSON.stringify(link)} without logging its code`, async () => {
        await service.handleDeepLink(link);

        expect(
          uiBeanHelper.detailBeanByInternalShareCode.calls.allArgs(),
        ).toEqual([['3E95E1']]);
        expect(uiAlert.showMessage.calls.count()).toBe(0);
        expect(JSON.stringify(uiLog.log.calls.allArgs())).not.toContain(
          '3E95E1',
        );
      });
    }

    it('lets the user choose the action of a tag link', async () => {
      uiBeanHelper.chooseNFCTagAction.and.resolveTo('EDIT');
      uiBeanHelper.editBeanByInternalShareCode.and.resolveTo();

      await service.handleDeepLink(
        'https://beanconqueror.com/app/nfc/#3E95E1/CHOOSE_ACTION',
      );

      expect(uiBeanHelper.editBeanByInternalShareCode.calls.allArgs()).toEqual([
        ['3E95E1'],
      ]);
    });

    it('rejects the NFC page without a bean code', async () => {
      await service.handleDeepLink('https://beanconqueror.com/app/nfc/');

      expect(uiBeanHelper.detailBeanByInternalShareCode.calls.count()).toBe(0);
      expect(uiAlert.showMessage.calls.allArgs()).toEqual([
        [
          'QR.WRONG_QRCODE_DESCRIPTION',
          'QR.WRONG_QRCODE_TITLE',
          undefined,
          true,
        ],
      ]);
    });

    for (const [name, link] of [
      ['a deleted bean', 'beanconqueror://int/bean/0DE1E7/CHOOSE_ACTION'],
      [
        'a deleted bean on a new tag',
        'https://beanconqueror.com/app/nfc/#0DE1E7/DETAIL',
      ],
      ['an unknown action', 'beanconqueror://int/bean/3E95E1/BREW'],
      ['a missing code', 'beanconqueror://int/bean/'],
    ]) {
      it(`tells the user about ${name} instead of doing nothing`, async () => {
        await service.handleDeepLink(link);

        expect(uiBeanHelper.chooseNFCTagAction.calls.count()).toBe(0);
        expect(uiBeanHelper.detailBeanByInternalShareCode.calls.count()).toBe(
          0,
        );
        expect(uiAlert.showMessage.calls.allArgs()).toEqual([notFound]);
      });
    }
  });
});
