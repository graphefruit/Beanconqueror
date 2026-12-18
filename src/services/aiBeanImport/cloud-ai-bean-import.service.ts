import { inject, Service } from '@angular/core';

import { Bean } from '../../classes/bean/bean';
import { errorSummary } from '../../classes/log/logSummary';
import { AI_PROVIDER_ENUM } from '../../enums/settings/aiProvider';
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

@Service()
export class CloudAIBeanImportService {
  private readonly uiLog = inject(UILog);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly ocrMetadata = inject(OcrMetadataService);
  private readonly cloudFieldExtraction = inject(CloudFieldExtractionService);
  private readonly cameraOcr = inject(CameraOcrService);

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
   * @param signal Cancels the request to the provider
   * @throws AIBeanImportError with step `ocr` when no photo holds text
   */
  public async extractBeanDataFromImages(
    photoPaths: string[],
    progress?: AiImportProgress,
    signal?: AbortSignal,
  ): Promise<Bean> {
    let currentStep: AIImportStep = 'init';
    try {
      // Step 1: Run OCR on all photos
      currentStep = 'ocr';
      progress?.('read');
      const { ocrResults } = await this.cameraOcr.ocrFromPhotoPaths(photoPaths);
      if (ocrResults.length === 0) {
        throw new Error('No text found on the photos');
      }

      // Step 2: Enrich with layout metadata and extract via cloud LLM
      currentStep = 'cloud_api';
      progress?.('analyse');
      return await this.processOcrAndExtractBean(ocrResults, signal);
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
   * OCR post-processing and cloud field extraction: enriches the OCR
   * results with layout metadata, then sends them to the cloud LLM.
   */
  private async processOcrAndExtractBean(
    ocrResults: MultiPassOcrResult[],
    signal?: AbortSignal,
  ): Promise<Bean> {
    const enrichedText =
      ocrResults.length === 1
        ? this.ocrMetadata.enrichWithLayoutMultiPass(ocrResults[0]).enrichedText
        : this.ocrMetadata.enrichMultiplePhotosMultiPass(ocrResults);

    // No language detection or vocabulary needed in the cloud.
    return this.cloudFieldExtraction.extractAllFields(
      enrichedText,
      undefined,
      undefined,
      signal,
    );
  }
}
