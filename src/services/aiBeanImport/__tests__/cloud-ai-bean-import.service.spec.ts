import { TestBed } from '@angular/core/testing';

import { Bean } from '../../../classes/bean/bean';
import { AI_PROVIDER_ENUM } from '../../../enums/settings/aiProvider';
import { UILog } from '../../uiLog';
import { UISettingsStorage } from '../../uiSettingsStorage';
import { CameraOcrService } from '../camera-ocr.service';
import { CloudAIBeanImportService } from '../cloud-ai-bean-import.service';
import { CloudFieldExtractionService } from '../cloud-field-extraction.service';
import { OcrMetadataService } from '../ocr-metadata.service';
import { ProductPageService } from '../product-page.service';

/** What a provider answers to a wrong key, quoted in the message. */
const PROVIDER_ANSWER =
  '{"error":{"message":"Incorrect API key provided: sk-abc123","org":"org-42"}}';

describe('CloudAIBeanImportService', () => {
  let service: CloudAIBeanImportService;
  let uiLog: { error: jasmine.Spy };
  let extractAllFields: jasmine.Spy;
  let extractFromLabelAndPage: jasmine.Spy;
  let extractFromPage: jasmine.Spy;
  let readPage: jasmine.Spy;
  let ocrFromPhotoPaths: jasmine.Spy;
  let settings: {
    ai_provider: AI_PROVIDER_ENUM;
    cloud_ai_api_key: string;
    cloud_ai_model: string;
  };

  beforeEach(() => {
    uiLog = { error: jasmine.createSpy('error') };
    extractAllFields = jasmine
      .createSpy('extractAllFields')
      .and.resolveTo(new Bean());
    extractFromLabelAndPage = jasmine
      .createSpy('extractFromLabelAndPage')
      .and.resolveTo({ bean: new Bean(), page: 'read' });
    extractFromPage = jasmine
      .createSpy('extractFromPage')
      .and.resolveTo(new Bean());
    readPage = jasmine.createSpy('read').and.resolveTo('page');
    ocrFromPhotoPaths = jasmine
      .createSpy('ocrFromPhotoPaths')
      .and.resolveTo({ ocrResults: [{}] });
    settings = {
      ai_provider: AI_PROVIDER_ENUM.OPENAI,
      cloud_ai_api_key: 'sk-abc123',
      cloud_ai_model: 'gpt-4o-mini',
    };
    TestBed.configureTestingModule({
      providers: [
        CloudAIBeanImportService,
        { provide: UILog, useValue: uiLog },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings },
        },
        {
          provide: OcrMetadataService,
          useValue: {
            enrichWithLayoutMultiPass: () => ({ enrichedText: 'label' }),
          },
        },
        {
          provide: CloudFieldExtractionService,
          useValue: {
            extractAllFields,
            extractFromLabelAndPage,
            extractFromPage,
          },
        },
        { provide: ProductPageService, useValue: { read: readPage } },
        { provide: CameraOcrService, useValue: { ocrFromPhotoPaths } },
      ],
    });
    service = TestBed.inject(CloudAIBeanImportService);
  });

  describe('is ready', () => {
    it('with a provider, a key and a model', () => {
      expect(service.checkReadiness()).toEqual({ ready: true });
    });

    it('not without a key or a model', () => {
      settings.cloud_ai_model = '';

      expect(service.checkReadiness()).toEqual({
        ready: false,
        reason: 'CLOUD_AI_NOT_CONFIGURED',
      });
    });

    it('not without a provider', () => {
      settings.ai_provider = AI_PROVIDER_ENUM.NO_PROVIDER;

      expect(service.checkReadiness()).toEqual({
        ready: false,
        reason: 'CLOUD_AI_NOT_CONFIGURED',
      });
    });

    it('not for Apple Intelligence, which runs on the device', () => {
      settings.ai_provider = AI_PROVIDER_ENUM.APPLE_INTELLIGENCE;

      expect(service.checkReadiness()).toEqual({
        ready: false,
        reason: 'APPLE_INTELLIGENCE_USE_ON_DEVICE',
      });
    });
  });

  it('reads the text, then hands it to the provider with the signal to cancel', async () => {
    const stages: string[] = [];
    const signal = new AbortController().signal;

    const { bean, page } = await service.extractBeanDataFromImages(
      ['photo.jpg'],
      (stage) => stages.push(stage),
      signal,
    );

    expect(bean).toEqual(jasmine.any(Bean));
    expect(page).toBeUndefined();
    expect(readPage).not.toHaveBeenCalled();
    expect(stages).toEqual(['read', 'analyse']);
    expect(extractAllFields).toHaveBeenCalledOnceWith(
      'label',
      undefined,
      undefined,
      signal,
    );
  });

  describe('with a product page', () => {
    const url = 'https://roaster.example/kiambu';
    const signal = new AbortController().signal;
    let stages: string[];

    function run() {
      stages = [];
      return service.extractBeanDataFromImages(
        ['photo.jpg'],
        (stage) => stages.push(stage),
        signal,
        url,
      );
    }

    it('hands label and page to the provider in one request', async () => {
      const { page, pageOnly } = await run();

      expect(page).toBe('read');
      expect(pageOnly).toBeUndefined();
      expect(readPage).toHaveBeenCalledOnceWith(url, signal);
      expect(stages).toEqual(['read', 'page', 'analyse']);
      expect(extractFromLabelAndPage).toHaveBeenCalledOnceWith(
        'label',
        'page',
        signal,
      );
      expect(extractAllFields).not.toHaveBeenCalled();
    });

    it('goes on with the label alone when the page cannot be read', async () => {
      readPage.and.resolveTo(undefined);

      expect((await run()).page).toBe('unreadable');
      expect(extractAllFields).toHaveBeenCalledTimes(1);
      expect(extractFromLabelAndPage).not.toHaveBeenCalled();
    });

    it('reads from the product page alone when no photos are given', async () => {
      stages = [];
      const result = await service.extractBeanDataFromImages(
        [],
        (stage) => stages.push(stage),
        signal,
        url,
      );

      expect(result.page).toBe('read');
      expect(stages).toEqual(['page', 'analyse']);
      expect(ocrFromPhotoPaths).not.toHaveBeenCalled();
      expect(extractFromPage).toHaveBeenCalledOnceWith('page', signal);
    });

    describe('beside photos without text', () => {
      beforeEach(() => ocrFromPhotoPaths.and.resolveTo({ ocrResults: [] }));

      it('goes on with the page alone and says so', async () => {
        const { page, pageOnly } = await run();

        expect(page).toBe('read');
        expect(pageOnly).toBeTrue();
        expect(stages).toEqual(['read', 'page', 'analyse']);
        expect(extractFromPage).toHaveBeenCalledOnceWith('page', signal);
      });

      it('fails at the photos when the page cannot be read either', async () => {
        readPage.and.resolveTo(undefined);

        await expectAsync(run()).toBeRejectedWith(
          jasmine.objectContaining({ step: 'ocr' }),
        );
        expect(stages).toEqual(['read', 'page']);
        expect(extractFromPage).not.toHaveBeenCalled();
      });

      it('fails at the page when it shows no coffee', async () => {
        extractFromPage.and.resolveTo(undefined);

        await expectAsync(run()).toBeRejectedWith(
          jasmine.objectContaining({ step: 'page' }),
        );
      });
    });

    for (const cancelledAt of ['read', 'page'] as const) {
      it(`asks the provider nothing when it is cancelled at the step "${cancelledAt}"`, async () => {
        const cancel = new AbortController();
        // As the page service does it: given up at once, with nothing read.
        readPage.and.callFake(
          (_: string, given: AbortSignal) =>
            new Promise((resolve) =>
              given.addEventListener('abort', () => resolve(undefined)),
            ),
        );
        stages = [];

        await expectAsync(
          service.extractBeanDataFromImages(
            ['photo.jpg'],
            (stage) => {
              stages.push(stage);
              if (stage === cancelledAt) {
                cancel.abort();
              }
            },
            cancel.signal,
            url,
          ),
        ).toBeRejected();

        expect(stages.at(-1)).toBe(cancelledAt);
        expect(extractAllFields).not.toHaveBeenCalled();
        expect(uiLog.error).not.toHaveBeenCalled();
      });
    }

    it('fails at the page when no photos are given and it cannot be read', async () => {
      readPage.and.resolveTo(undefined);

      await expectAsync(
        service.extractBeanDataFromImages([], undefined, signal, url),
      ).toBeRejectedWith(jasmine.objectContaining({ step: 'page' }));
      expect(extractFromPage).not.toHaveBeenCalled();
    });

    it('fails at the page when no photos are given and it shows no coffee', async () => {
      extractFromPage.and.resolveTo(undefined);

      await expectAsync(
        service.extractBeanDataFromImages([], undefined, signal, url),
      ).toBeRejectedWith(jasmine.objectContaining({ step: 'page' }));
    });

    it('fails at the provider when no photos are given and it does not answer', async () => {
      extractFromPage.and.rejectWith(new Error('no JSON'));

      await expectAsync(
        service.extractBeanDataFromImages([], undefined, signal, url),
      ).toBeRejectedWith(jasmine.objectContaining({ step: 'cloud_api' }));
    });
  });

  it('fails at reading when the photos hold no text', async () => {
    ocrFromPhotoPaths.and.resolveTo({ ocrResults: [] });

    await expectAsync(
      service.extractBeanDataFromImages(['photo.jpg']),
    ).toBeRejectedWith(jasmine.objectContaining({ step: 'ocr' }));
    expect(extractAllFields).not.toHaveBeenCalled();
  });

  it('logs a failure of the provider with its status, not its answer', async () => {
    extractAllFields.and.rejectWith(
      Object.assign(
        new Error(`Cloud LLM API error (401): ${PROVIDER_ANSWER}`),
        { status: 401 },
      ),
    );

    await expectAsync(
      service.extractBeanDataFromImages(['photo.jpg']),
    ).toBeRejectedWithError(
      `[cloud_api] Cloud LLM API error (401): ${PROVIDER_ANSWER}`,
    );

    expect(uiLog.error.calls.allArgs()).toEqual([
      [
        'Cloud AI Multi-Photo Import error at step [cloud_api]',
        'Error (status 401)',
      ],
    ]);
  });

  it('logs nothing when the user cancelled', async () => {
    const cancel = new AbortController();
    cancel.abort();
    extractAllFields.and.rejectWith(new DOMException('aborted', 'AbortError'));

    await expectAsync(
      service.extractBeanDataFromImages(
        ['photo.jpg'],
        undefined,
        cancel.signal,
      ),
    ).toBeRejected();

    expect(uiLog.error).not.toHaveBeenCalled();
  });
});
