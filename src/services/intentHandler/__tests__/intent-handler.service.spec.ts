import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { App, type URLOpenListenerEvent } from '@capacitor/app';
import { AppWeb } from '@capacitor/app/dist/esm/web';
import { TranslateService } from '@ngx-translate/core';

import { SanremoProfileLinks } from '../../../app/sanremo/sanremo-profile-links.service';
import { Settings } from '../../../classes/settings/settings';
import IntentHandlerTracking from '../../../data/tracking/intentHandlerTracking';
import QR_TRACKING from '../../../data/tracking/qrTracking';
import { BrewImportService } from '../../brewImport/brew-import.service';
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
  let beanStorage: jasmine.SpyObj<UIBeanStorage>;
  let millStorage: jasmine.SpyObj<UIMillStorage>;
  let preparationStorage: jasmine.SpyObj<UIPreparationStorage>;
  let brewStorage: jasmine.SpyObj<UIBrewStorage>;
  let settingsStorage: jasmine.SpyObj<UISettingsStorage>;
  let quickActions: jasmine.SpyObj<QuickActionService>;
  let platform: jasmine.SpyObj<Platform>;
  let sanremoLinks: { open: jasmine.Spy };

  beforeEach(() => {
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
    uiAlert.isLoadingSpinnerShown.and.returnValue(false);
    beanStorage.removeByUUID.and.resolveTo(true);
    millStorage.removeByUUID.and.resolveTo(true);
    preparationStorage.removeByUUID.and.resolveTo(true);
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
        { provide: BrewImportService, useValue: {} },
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
      expect(uiAlert.showLoadingSpinner.calls.allArgs()).toEqual([
        ['WAIT.BEAN'],
      ]);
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

      expect(uiAlert.showLoadingSpinner.calls.allArgs()).toEqual([
        ['WAIT.BEAN'],
      ]);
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
