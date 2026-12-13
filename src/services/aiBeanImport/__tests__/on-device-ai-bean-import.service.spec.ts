import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { Capacitor } from '@capacitor/core';
import { CapgoLLMWeb } from '@capgo/capacitor-llm/dist/esm/web';
import { TranslateService } from '@ngx-translate/core';

import { Bean } from '../../../classes/bean/bean';
import { UIAlert } from '../../uiAlert';
import { UILog } from '../../uiLog';
import { AIImportExamplesService } from '../ai-import-examples.service';
import { CameraOcrService } from '../camera-ocr.service';
import { FieldExtractionService } from '../field-extraction.service';
import { GEMINI_NANO, GeminiNano, GeminiNanoStatus } from '../gemini-nano';
import { OcrMetadataService } from '../ocr-metadata.service';
import { OnDeviceAIBeanImportService } from '../on-device-ai-bean-import.service';

describe('OnDeviceAIBeanImportService', () => {
  let nano: jasmine.SpyObj<GeminiNano>;
  const logError = jasmine.createSpy('error');
  const hideLoadingSpinner = jasmine.createSpy('hideLoadingSpinner');
  const showMessage = jasmine.createSpy('showMessage');
  let cameraOcr: jasmine.SpyObj<CameraOcrService>;
  let extractAllFields: jasmine.Spy<FieldExtractionService['extractAllFields']>;
  let cleanupPhotos: jasmine.Spy<CameraOcrService['cleanupPhotos']>;
  let platform: string;
  const bean = new Bean();

  function service(): OnDeviceAIBeanImportService {
    return TestBed.inject(OnDeviceAIBeanImportService);
  }

  function given(status: GeminiNanoStatus): void {
    nano.status.and.resolveTo(status);
  }

  beforeEach(() => {
    platform = 'android';
    nano = jasmine.createSpyObj<GeminiNano>('GeminiNano', {
      status: Promise.resolve('available'),
      download: Promise.resolve(),
    });
    logError.calls.reset();
    hideLoadingSpinner.calls.reset();
    hideLoadingSpinner.and.resolveTo();
    showMessage.calls.reset();
    showMessage.and.resolveTo();
    cameraOcr = jasmine.createSpyObj<CameraOcrService>('CameraOcrService', {
      captureAndOcr: Promise.resolve({
        ocrResult: { passes: [] } as never,
        rawText: 'Guji',
      }),
      ocrFromPhotoPaths: Promise.resolve({
        ocrResults: [{} as never, {} as never],
        rawTexts: ['Guji', 'Natural'],
      }),
    });
    cleanupPhotos = jasmine.createSpy('cleanupPhotos').and.resolveTo();
    cameraOcr.cleanupPhotos = cleanupPhotos;
    extractAllFields = jasmine
      .createSpy('extractAllFields')
      .and.resolveTo(bean);
    TestBed.configureTestingModule({
      providers: [
        OnDeviceAIBeanImportService,
        { provide: GEMINI_NANO, useValue: nano },
        { provide: UILog, useValue: { log: () => undefined, error: logError } },
        {
          provide: UIAlert,
          useValue: {
            hideLoadingSpinner,
            showMessage,
            setLoadingSpinnerMessage: () => undefined,
          },
        },
        { provide: CameraOcrService, useValue: cameraOcr },
        { provide: FieldExtractionService, useValue: { extractAllFields } },
        {
          provide: TranslateService,
          useValue: { instant: (k: string) => k, getCurrentLang: () => 'de' },
        },
        { provide: Platform, useValue: { is: (p: string) => p === platform } },
        {
          provide: OcrMetadataService,
          useValue: {
            enrichWithLayoutMultiPass: () => ({ enrichedText: 'one label' }),
            enrichMultiplePhotosMultiPass: () => 'two labels',
          },
        },
        {
          provide: AIImportExamplesService,
          useValue: { getLanguageDetectionKeywords: () => Promise.resolve('') },
        },
      ],
    });
  });

  describe('on Android', () => {
    it('is ready once Gemini Nano is on the device', async () => {
      expect(await service().checkReadiness()).toEqual({ ready: true });
      expect(nano.download).not.toHaveBeenCalled();
    });

    it('starts the one-time download of a missing model and says so', async () => {
      given('downloadable');

      expect(await service().checkReadiness()).toEqual({
        ready: false,
        message: 'AI_IMPORT_GEMINI_NANO_DOWNLOAD_STARTED',
      });
      expect(nano.download).toHaveBeenCalledTimes(1);
    });

    it('asks to wait while the model is downloading', async () => {
      given('downloading');

      expect(await service().checkReadiness()).toEqual({
        ready: false,
        message: 'AI_IMPORT_GEMINI_NANO_DOWNLOADING',
      });
      expect(nano.download).not.toHaveBeenCalled();
    });

    it('says that the device has no Gemini Nano', async () => {
      given('unavailable');

      expect(await service().checkReadiness()).toEqual({
        ready: false,
        message: 'AI_IMPORT_REQUIRES_GEMINI_NANO',
      });
    });

    it('takes a failed status check as no Gemini Nano and logs it', async () => {
      nano.status.and.rejectWith(new Error('AICore not installed'));

      expect(await service().checkReadiness()).toEqual({
        ready: false,
        message: 'AI_IMPORT_REQUIRES_GEMINI_NANO',
      });
      expect(logError).toHaveBeenCalledWith(
        jasmine.stringContaining('AICore not installed'),
      );
    });

    it('says when the download cannot start and logs why', async () => {
      given('downloadable');
      nano.download.and.rejectWith(new Error('No network'));

      expect(await service().checkReadiness()).toEqual({
        ready: false,
        message: 'AI_IMPORT_GEMINI_NANO_DOWNLOAD_FAILED',
      });
      expect(logError).toHaveBeenCalledWith(
        jasmine.stringContaining('No network'),
      );
    });
  });

  it('never asks for Gemini Nano on iOS', async () => {
    platform = 'ios';

    await service().checkReadiness();

    expect(nano.status).not.toHaveBeenCalled();
  });

  describe('the import', () => {
    it('reads a photo and extracts the bean in the label, English and app language', async () => {
      expect(await service().captureAndExtractBeanData()).toBe(bean);

      expect(extractAllFields).toHaveBeenCalledOnceWith('one label', [
        'en',
        'de',
      ]);
      expect(hideLoadingSpinner).toHaveBeenCalled();
    });

    it('tries the examples of the language the model detects first', async () => {
      platform = 'ios';
      spyOn(Capacitor, 'getPlatform').and.returnValue('ios');
      const listeners = new Map<string, (event: { text?: string }) => void>();
      spyOn(CapgoLLMWeb.prototype, 'setModel').and.resolveTo();
      spyOn(CapgoLLMWeb.prototype, 'createChat').and.resolveTo({ id: 'c' });
      spyOn(CapgoLLMWeb.prototype, 'addListener').and.callFake(((
        eventName: string,
        callback: (event: { text?: string }) => void,
      ) => {
        listeners.set(eventName, callback);
        return Promise.resolve({ remove: () => Promise.resolve() });
      }) as never);
      spyOn(CapgoLLMWeb.prototype, 'sendMessage').and.callFake(() => {
        listeners.get('textFromAi')({ text: 'FR' });
        listeners.get('aiFinished')({});
        return Promise.resolve();
      });

      await service().captureAndExtractBeanData();

      expect(extractAllFields).toHaveBeenCalledOnceWith('one label', [
        'fr',
        'en',
        'de',
      ]);
    });

    it('ends quietly when the photo is cancelled', async () => {
      cameraOcr.captureAndOcr.and.resolveTo(null);

      expect(await service().captureAndExtractBeanData()).toBeNull();
      expect(extractAllFields).not.toHaveBeenCalled();
    });

    it('names the step that failed and hides the spinner', async () => {
      cameraOcr.captureAndOcr.and.rejectWith(new Error('Camera denied'));

      await expectAsync(service().captureAndExtractBeanData()).toBeRejectedWith(
        jasmine.objectContaining({
          message: '[camera_permission] Camera denied',
          step: 'camera_permission',
        }),
      );
      expect(hideLoadingSpinner).toHaveBeenCalled();
    });

    it('extracts one bean from several photos and keeps them to attach', async () => {
      expect(
        await service().extractBeanDataFromImages(['a.jpg', 'b.jpg'], true),
      ).toEqual({ bean, attachmentPaths: ['a.jpg', 'b.jpg'] });

      expect(extractAllFields).toHaveBeenCalledOnceWith('two labels', [
        'en',
        'de',
      ]);
      expect(cleanupPhotos).not.toHaveBeenCalled();
    });

    it('deletes the photos it shall not attach', async () => {
      expect(
        await service().extractBeanDataFromImages(['a.jpg'], false),
      ).toEqual({ bean });

      expect(cleanupPhotos).toHaveBeenCalledOnceWith(['a.jpg']);
    });

    it('says when the photos hold no text', async () => {
      cameraOcr.ocrFromPhotoPaths.and.resolveTo({
        ocrResults: [],
        rawTexts: [],
      });

      expect(
        await service().extractBeanDataFromImages(['a.jpg'], false),
      ).toBeNull();

      expect(showMessage).toHaveBeenCalledWith(
        'AI_IMPORT_NO_TEXT_FOUND',
        'AI_IMPORT_NOT_AVAILABLE',
        undefined,
        true,
      );
      expect(cleanupPhotos).toHaveBeenCalledOnceWith(['a.jpg']);
      expect(extractAllFields).not.toHaveBeenCalled();
    });

    it('names the step when reading the photos fails', async () => {
      cameraOcr.ocrFromPhotoPaths.and.rejectWith('no file');

      await expectAsync(
        service().extractBeanDataFromImages(['a.jpg'], true),
      ).toBeRejectedWith(
        jasmine.objectContaining({ message: '[ocr] no file', step: 'ocr' }),
      );
    });
  });
});
