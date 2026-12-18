import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { AI_PROVIDER_ENUM } from '../../../../enums/settings/aiProvider';
import { CloudAIBeanImportService } from '../../../../services/aiBeanImport/cloud-ai-bean-import.service';
import { OnDeviceAIBeanImportService } from '../../../../services/aiBeanImport/on-device-ai-bean-import.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIImage } from '../../../../services/uiImage';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { AiImportFlow } from '../ai-import-flow';
import { AiImportProblemSheetComponent } from '../ai-import-problem-sheet.component';
import { AiImportPage } from '../ai-import.page';

describe('AiImportFlow', () => {
  const settings = signal({ ai_provider: AI_PROVIDER_ENUM.OPENAI });
  let cloudReady: jasmine.Spy;
  let deviceReady: jasmine.Spy;
  let takePhoto: jasmine.Spy;
  let reportPhotoNotAdded: jasmine.Spy;
  let deletePhoto: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let ask: jasmine.Spy;
  let page: jasmine.Spy;

  beforeEach(() => {
    settings.set({ ai_provider: AI_PROVIDER_ENUM.OPENAI });
    cloudReady = jasmine
      .createSpy('cloudReady')
      .and.returnValue({ ready: true });
    deviceReady = jasmine
      .createSpy('deviceReady')
      .and.resolveTo({ ready: true });
    takePhoto = jasmine.createSpy('takePhoto').and.resolveTo('front.jpg');
    reportPhotoNotAdded = jasmine.createSpy('reportPhotoNotAdded');
    deletePhoto = jasmine.createSpy('deletePhoto').and.resolveTo();
    trackEvent = jasmine.createSpy('trackEvent');
    ask = spyOn(AiImportProblemSheetComponent, 'ask').and.resolveTo(undefined);
    page = spyOn(AiImportPage, 'open').and.resolveTo(undefined);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: {} },
        { provide: SettingsStore, useValue: { settings } },
        {
          provide: CloudAIBeanImportService,
          useValue: { checkReadiness: cloudReady },
        },
        {
          provide: OnDeviceAIBeanImportService,
          useValue: { checkReadiness: deviceReady },
        },
        {
          provide: UIImage,
          useValue: { takePhoto, reportPhotoNotAdded, deletePhoto },
        },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: TabletLayoutService, useValue: { tablet: signal(false) } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  function run() {
    return TestBed.inject(AiImportFlow).run();
  }

  it('opens the camera at once, then the photo page with the photo', async () => {
    const outcome = { kind: 'manual' as const, photos: [] };
    page.and.resolveTo(outcome);

    expect(await run()).toBe(outcome);

    expect(takePhoto).toHaveBeenCalledTimes(1);
    expect(page).toHaveBeenCalledOnceWith(jasmine.anything(), ['front.jpg']);
    expect(trackEvent.calls.allArgs()).toEqual([
      ['BEAN', 'AI_IMPORT_CLOUD_START'],
    ]);
    expect(deviceReady).not.toHaveBeenCalled();
  });

  it('shows the photo page without a photo when the camera was closed', async () => {
    const cancelled = new Error('User cancelled photos app');
    takePhoto.and.rejectWith(cancelled);

    await run();

    expect(reportPhotoNotAdded).toHaveBeenCalledOnceWith(cancelled);
    expect(page).toHaveBeenCalledOnceWith(jasmine.anything(), []);
  });

  it('asks the device on the device', async () => {
    settings.set({ ai_provider: AI_PROVIDER_ENUM.APPLE_INTELLIGENCE });

    await run();

    expect(deviceReady).toHaveBeenCalledTimes(1);
    expect(cloudReady).not.toHaveBeenCalled();
    expect(trackEvent).toHaveBeenCalledWith('BEAN', 'AI_IMPORT_START');
  });

  describe('when it cannot run', () => {
    it('says why before the camera and leads to the settings', async () => {
      cloudReady.and.returnValue({
        ready: false,
        reason: 'CLOUD_AI_NOT_CONFIGURED',
      });
      ask.and.resolveTo('settings');

      expect(await run()).toEqual({ kind: 'settings', setting: 'ai.provider' });

      expect(ask).toHaveBeenCalledOnceWith(
        jasmine.anything(),
        false,
        jasmine.objectContaining({ title: 'AI_IMPORT_SETUP_TITLE' }),
        'Set up AI import',
      );
      expect(trackEvent.calls.allArgs()).toEqual([
        ['BEAN', 'AI_IMPORT_CLOUD_START'],
        ['BEAN', 'AI_IMPORT_NOT_AVAILABLE'],
      ]);
      expect(takePhoto).not.toHaveBeenCalled();
      expect(page).not.toHaveBeenCalled();
    });

    it('ends when the sheet is closed', async () => {
      settings.set({ ai_provider: AI_PROVIDER_ENUM.GEMINI_NANO });
      deviceReady.and.resolveTo({
        ready: false,
        reason: 'AI_IMPORT_GEMINI_NANO_DOWNLOADING',
      });

      expect(await run()).toBeUndefined();

      expect(ask).toHaveBeenCalledOnceWith(
        jasmine.anything(),
        false,
        jasmine.objectContaining({ title: 'AI_IMPORT_NANO_LOADING_TITLE' }),
        'Gemini Nano is loading',
      );
      expect(takePhoto).not.toHaveBeenCalled();
    });
  });

  describe('discard', () => {
    it('deletes the photos of a result nobody takes', async () => {
      const outcome = { kind: 'manual' as const, photos: ['a.jpg', 'b.jpg'] };

      await TestBed.inject(AiImportFlow).discard(outcome);

      expect(deletePhoto.calls.allArgs()).toEqual([
        [outcome, 'a.jpg'],
        [outcome, 'b.jpg'],
      ]);
    });

    it('has nothing to delete on the way to the settings', async () => {
      await TestBed.inject(AiImportFlow).discard({
        kind: 'settings',
        setting: 'ai.apiKey',
      });

      expect(deletePhoto).not.toHaveBeenCalled();
    });
  });
});
