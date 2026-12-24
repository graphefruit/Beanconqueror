import { inject, Service } from '@angular/core';

import { Bean } from '../../classes/bean/bean';
import { errorSummary } from '../../classes/log/logSummary';
import { AI_PROVIDER_ENUM } from '../../enums/settings/aiProvider';
import type { ProductPageResult } from '../../stores/beans/bean-ai-import-rules';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';
import {
  AiImportProgress,
  AIImportStep,
  createAIBeanImportError,
} from './ai-bean-import-error';
import { CameraOcrService, MultiPassOcrResult } from './camera-ocr.service';
import { CloudFieldExtractionService } from './cloud-field-extraction.service';
import { OcrMetadataService } from './ocr-metadata.service';
import { AIReadinessResult } from './on-device-ai-bean-import.service';
import { ProductPageService } from './product-page.service';

/** The bean of an import; with a product page, what came of it. */
export interface CloudBeanImport {
  readonly bean: Bean;
  readonly page?: ProductPageResult;
  /** No photo was given or held text: the bean comes from the page alone. */
  readonly pageOnly?: true;
}

@Service()
export class CloudAIBeanImportService {
  private readonly uiLog = inject(UILog);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly ocrMetadata = inject(OcrMetadataService);
  private readonly cloudFieldExtraction = inject(CloudFieldExtractionService);
  private readonly cameraOcr = inject(CameraOcrService);
  private readonly productPage = inject(ProductPageService);

  /**
   * Check if cloud AI is configured and ready to use.
   */
  public checkReadiness(): AIReadinessResult {
    const settings = this.uiSettingsStorage.getSettings();
    if (settings.ai_provider === AI_PROVIDER_ENUM.APPLE_INTELLIGENCE) {
      return { ready: false, reason: 'APPLE_INTELLIGENCE_USE_ON_DEVICE' };
    }
    if (
      settings.ai_provider === AI_PROVIDER_ENUM.NO_PROVIDER ||
      !settings.cloud_ai_api_key ||
      !settings.cloud_ai_model
    ) {
      return { ready: false, reason: 'CLOUD_AI_NOT_CONFIGURED' };
    }
    return { ready: true };
  }

  /**
   * Extract bean data from photos using OCR + Cloud LLM. The photos stay
   * where they are: the caller decides whether they are kept.
   *
   * @param photoPaths Array of file paths to process
   * @param progress Told each step as it starts
   * @param signal Cancels the requests
   * @param pageUrl The product page of the coffee, read beside the photos; it
   *   is enough on its own, without photos or beside photos without text
   * @throws AIBeanImportError with step `ocr` when neither the photos nor the
   *   page hold text, with step `page` when the page has to do alone and
   *   cannot be read or shows no coffee
   */
  public async extractBeanDataFromImages(
    photoPaths: string[],
    progress?: AiImportProgress,
    signal?: AbortSignal,
    pageUrl?: string,
  ): Promise<CloudBeanImport> {
    let currentStep: AIImportStep = 'init';
    const setStep = (step: AIImportStep) => {
      currentStep = step;
    };
    try {
      // Step 1: Run OCR on all photos and read the page
      const { ocrResults, page } = await this.readSources(
        photoPaths,
        pageUrl,
        setStep,
        progress,
        signal,
      );

      // Step 2: Enrich with layout metadata and extract via cloud LLM
      setStep('cloud_api');
      progress?.('analyse');
      const read = await this.analyse(ocrResults, page, signal);
      if (read === undefined) {
        setStep('page');
        throw new Error('Product page shows no coffee');
      }
      return pageUrl ? { page: 'unreadable', ...read } : read;
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : typeof error === 'string'
            ? error
            : 'Unknown error';
      // Cancelled by the user: nothing went wrong.
      if (!signal?.aborted) {
        // The message can quote the answer of the provider.
        this.uiLog.error(
          `Cloud AI Multi-Photo Import error at step [${currentStep}]`,
          errorSummary(error),
        );
      }

      throw createAIBeanImportError(
        `[${currentStep}] ${errorMessage}`,
        currentStep,
        error,
      );
    }
  }

  /**
   * The text of the photos and of the page, one of them at least. The page is
   * what is missing only where no photo was given, else the photos are.
   */
  private async readSources(
    photoPaths: string[],
    pageUrl: string | undefined,
    setStep: (step: AIImportStep) => void,
    progress: AiImportProgress | undefined,
    signal: AbortSignal | undefined,
  ): Promise<{ ocrResults: MultiPassOcrResult[]; page?: string }> {
    // The page loads while the photos are read.
    const pageText = pageUrl
      ? this.productPage.read(pageUrl, signal)
      : undefined;

    let ocrResults: MultiPassOcrResult[] = [];
    if (photoPaths.length > 0 || pageText === undefined) {
      setStep('ocr');
      progress?.('read');
      ({ ocrResults } = await this.cameraOcr.ocrFromPhotoPaths(photoPaths));
      signal?.throwIfAborted();
    } else {
      setStep('page');
    }

    let page: string | undefined;
    if (pageText !== undefined) {
      progress?.('page');
      page = await pageText;
      signal?.throwIfAborted();
    }
    if (ocrResults.length === 0 && page === undefined) {
      throw new Error('No text found on the photos or the product page');
    }
    return { ocrResults, page };
  }

  /**
   * Asks the provider about the text of the photos, of the page, or of both
   * in one request; nothing when the page alone shows no coffee.
   */
  private async analyse(
    ocrResults: MultiPassOcrResult[],
    page: string | undefined,
    signal: AbortSignal | undefined,
  ): Promise<CloudBeanImport | undefined> {
    if (page === undefined) {
      // No language detection or vocabulary needed in the cloud.
      return {
        bean: await this.cloudFieldExtraction.extractAllFields(
          this.labelText(ocrResults),
          undefined,
          undefined,
          signal,
        ),
      };
    }
    if (ocrResults.length === 0) {
      const bean = await this.cloudFieldExtraction.extractFromPage(
        page,
        signal,
      );
      return bean && { bean, page: 'read', pageOnly: true };
    }
    return this.cloudFieldExtraction.extractFromLabelAndPage(
      this.labelText(ocrResults),
      page,
      signal,
    );
  }

  /** The text of the photos with its layout, as the prompt takes it. */
  private labelText(ocrResults: MultiPassOcrResult[]): string {
    return ocrResults.length === 1
      ? this.ocrMetadata.enrichWithLayoutMultiPass(ocrResults[0]).enrichedText
      : this.ocrMetadata.enrichMultiplePhotosMultiPass(ocrResults);
  }
}
