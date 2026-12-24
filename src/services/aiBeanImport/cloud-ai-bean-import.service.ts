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
   * @param pageUrl The product page of the coffee, read beside the photos
   * @throws AIBeanImportError with step `ocr` when no photo holds text
   */
  public async extractBeanDataFromImages(
    photoPaths: string[],
    progress?: AiImportProgress,
    signal?: AbortSignal,
    pageUrl?: string,
  ): Promise<CloudBeanImport> {
    let currentStep: AIImportStep = 'init';
    try {
      // The page loads while the photos are read.
      const pageText = pageUrl
        ? this.productPage.read(pageUrl, signal)
        : undefined;

      if (photoPaths.length === 0 && pageText !== undefined) {
        return await this.extractFromPageOnly(
          pageText,
          progress,
          signal,
          (step) => {
            currentStep = step;
          },
        );
      }

      // Step 1: Run OCR on all photos
      currentStep = 'ocr';
      progress?.('read');
      const { ocrResults } = await this.cameraOcr.ocrFromPhotoPaths(photoPaths);
      if (ocrResults.length === 0) {
        throw new Error('No text found on the photos');
      }

      let page: string | undefined;
      if (pageText !== undefined) {
        progress?.('page');
        page = await pageText;
      }

      // Step 2: Enrich with layout metadata and extract via cloud LLM
      currentStep = 'cloud_api';
      progress?.('analyse');
      const read = await this.analyse(this.labelText(ocrResults), page, signal);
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
   * Reads and analyses a product page without photos. One that shows no
   * coffee is no better than one that cannot be read.
   */
  private async extractFromPageOnly(
    pageText: Promise<string | undefined>,
    progress: AiImportProgress | undefined,
    signal: AbortSignal | undefined,
    setStep: (step: AIImportStep) => void,
  ): Promise<CloudBeanImport> {
    setStep('page');
    progress?.('page');
    const page = await pageText;
    if (page === undefined) {
      throw new Error('Product page could not be read');
    }
    setStep('cloud_api');
    progress?.('analyse');
    const bean = await this.cloudFieldExtraction.extractFromPage(page, signal);
    if (!bean) {
      setStep('page');
      throw new Error('Product page shows no coffee');
    }
    return { bean, page: 'read' };
  }

  /** Asks the provider about the label, with the text of the page where it was read. */
  private async analyse(
    label: string,
    page: string | undefined,
    signal: AbortSignal | undefined,
  ): Promise<CloudBeanImport> {
    if (page === undefined) {
      // No language detection or vocabulary needed in the cloud.
      return {
        bean: await this.cloudFieldExtraction.extractAllFields(
          label,
          undefined,
          undefined,
          signal,
        ),
      };
    }
    return this.cloudFieldExtraction.extractFromLabelAndPage(
      label,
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
