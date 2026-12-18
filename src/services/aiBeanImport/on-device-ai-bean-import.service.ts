import { inject, Service } from '@angular/core';

import { Platform } from '@ionic/angular';

import { CapgoLLM } from '@capgo/capacitor-llm';
import { TranslateService } from '@ngx-translate/core';

import { Bean } from '../../classes/bean/bean';
import { LLM_TIMEOUT_LANGUAGE_DETECTION_MS } from '../../data/ai-import/ai-import-constants';
import {
  AI_IMPORT_LANGUAGE_DETECTION_PROMPT,
  LANGUAGE_DETECTION_INSTRUCTIONS,
} from '../../data/ai-import/ai-import-prompt';
import { canRunAppleIntelligence } from '../../stores/settings/ai-provider-rules';
import { describeError } from '../describe-error';
import { UILog } from '../uiLog';
import {
  AiImportProgress,
  AIImportStep,
  createAIBeanImportError,
} from './ai-bean-import-error';
import { AIImportExamplesService } from './ai-import-examples.service';
import { CameraOcrService, MultiPassOcrResult } from './camera-ocr.service';
import { FieldExtractionService } from './field-extraction.service';
import {
  GEMINI_NANO,
  geminiNanoNotReadyKey,
  GeminiNanoStatus,
} from './gemini-nano';
import { sendLLMPrompt } from './llm-communication.service';
import { OcrMetadataService } from './ocr-metadata.service';

export interface AIReadinessResult {
  ready: boolean;
  /** The translation key of why the import cannot run yet. */
  reason?: string;
}

@Service()
export class OnDeviceAIBeanImportService {
  private readonly translate = inject(TranslateService);
  private readonly platform = inject(Platform);
  private readonly uiLog = inject(UILog);
  private readonly fieldExtraction = inject(FieldExtractionService);
  private readonly ocrMetadata = inject(OcrMetadataService);
  private readonly aiImportExamples = inject(AIImportExamplesService);
  private readonly cameraOcr = inject(CameraOcrService);
  private readonly geminiNano = inject(GEMINI_NANO);

  /**
   * Check if the device supports AI-based import (Apple Intelligence on iOS 18.1+, Gemini Nano on Android)
   */
  public async checkReadiness(): Promise<AIReadinessResult> {
    return this.platform.is('android')
      ? this.checkGeminiNanoReadiness()
      : this.checkAppleIntelligenceReadiness();
  }

  private async checkAppleIntelligenceReadiness(): Promise<AIReadinessResult> {
    try {
      const { readiness } = await CapgoLLM.getReadiness();
      this.uiLog.log('AI Readiness check result: ' + readiness);
      if (readiness === 'ready') {
        return { ready: true };
      }
      // Switched off or still loading its model, or not on this device at all.
      return this.notReady(
        canRunAppleIntelligence(readiness)
          ? 'AI_IMPORT_REQUIRES_APPLE_INTELLIGENCE'
          : 'AI_IMPORT_APPLE_INTELLIGENCE_UNSUPPORTED',
      );
    } catch (error) {
      this.uiLog.error('Error checking AI readiness: ' + error);
      return this.notReady('AI_IMPORT_APPLE_INTELLIGENCE_UNSUPPORTED');
    }
  }

  private async checkGeminiNanoReadiness(): Promise<AIReadinessResult> {
    let status: GeminiNanoStatus = 'unavailable';
    try {
      status = await this.geminiNano.status();
      this.uiLog.log('Gemini Nano status: ' + status);
      if (status === 'downloadable') {
        await this.geminiNano.download();
      }
    } catch (error) {
      this.uiLog.error('Error preparing Gemini Nano: ' + error);
      if (status === 'downloadable') {
        return this.notReady('AI_IMPORT_GEMINI_NANO_DOWNLOAD_FAILED');
      }
    }
    const key = geminiNanoNotReadyKey(status);
    return key ? this.notReady(key) : { ready: true };
  }

  private notReady(reason: string): AIReadinessResult {
    return { ready: false, reason };
  }

  /**
   * Extract bean data from photos using OCR + LLM. Photos are read one after
   * the other; their text is joined, then the fields are extracted. The
   * photos stay where they are: the caller decides whether they are kept.
   *
   * @param photoPaths Array of file paths to process
   * @param progress Told each step as it starts
   * @throws AIBeanImportError with step `ocr` when no photo holds text
   */
  public async extractBeanDataFromImages(
    photoPaths: string[],
    progress?: AiImportProgress,
  ): Promise<Bean> {
    let currentStep: AIImportStep = 'init';
    try {
      // Step 1: Run OCR on all photos
      currentStep = 'ocr';
      progress?.('read');
      const { ocrResults, rawTexts } =
        await this.cameraOcr.ocrFromPhotoPaths(photoPaths);
      if (ocrResults.length === 0) {
        throw new Error('No text found on the photos');
      }

      // Step 2: Shared processing pipeline (enrich → detect language → extract fields)
      currentStep = 'processing';
      return await this.processOcrAndExtractBean(
        ocrResults,
        rawTexts,
        progress,
      );
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : describeError(error);
      this.uiLog.error(
        `AI Multi-Photo Import error at step [${currentStep}]: ${errorMessage}`,
      );
      this.uiLog.error('Full error: ' + JSON.stringify(error));

      // Re-throw with more context
      throw createAIBeanImportError(
        `[${currentStep}] ${errorMessage}`,
        currentStep,
        error,
      );
    }
  }

  /**
   * Shared pipeline for OCR post-processing and field extraction.
   * Takes OCR result(s), enriches with layout, detects language, and extracts fields.
   */
  private async processOcrAndExtractBean(
    ocrResults: MultiPassOcrResult[],
    rawTexts: string[],
    progress?: AiImportProgress,
  ): Promise<Bean> {
    // Step 1: Enrich with layout metadata (multi-pass aware)
    const enrichedText =
      ocrResults.length === 1
        ? this.ocrMetadata.enrichWithLayoutMultiPass(ocrResults[0]).enrichedText
        : this.ocrMetadata.enrichMultiplePhotosMultiPass(ocrResults);

    // Step 2: Prepare raw text for language detection
    const combinedRawText = this.concatenateOCRResults(rawTexts);

    // Step 3: Detect language (on raw text - layout tags would confuse detection)
    progress?.('language');
    const detectedLanguage = await this.detectLanguage(combinedRawText);
    this.uiLog.log('Detected language: ' + detectedLanguage);

    // Step 4: Get languages for examples
    const userLanguage = this.translate.getCurrentLang() ?? 'en';
    const languagesToUse = this.getLanguagesToUse(
      detectedLanguage,
      userLanguage,
    );
    // Step 5: Extract fields
    progress?.('analyse');

    return this.fieldExtraction.extractAllFields(enrichedText, languagesToUse);
  }

  /**
   * Concatenate OCR results from multiple photos with section markers.
   * For single photo, returns text as-is without markers.
   */
  private concatenateOCRResults(ocrTexts: string[]): string {
    if (ocrTexts.length === 1) {
      return ocrTexts[0];
    }

    return ocrTexts
      .map((text, i) => `--- Label ${i + 1} of ${ocrTexts.length} ---\n${text}`)
      .join('\n\n');
  }

  /**
   * Detect the language of the OCR text using LLM
   */
  private async detectLanguage(ocrText: string): Promise<string | null> {
    try {
      // Load language detection keywords from i18n
      const languageIndicators =
        await this.aiImportExamples.getLanguageDetectionKeywords();

      // Build the language detection prompt
      const prompt = AI_IMPORT_LANGUAGE_DETECTION_PROMPT.replace(
        '{{LANGUAGE_INDICATORS}}',
        languageIndicators,
      ).replace('{{OCR_TEXT}}', ocrText);

      // Send to LLM with timeout for language detection
      const response = await sendLLMPrompt(prompt, {
        timeoutMs: LLM_TIMEOUT_LANGUAGE_DETECTION_MS,
        instructions: LANGUAGE_DETECTION_INSTRUCTIONS,
        logger: this.uiLog,
      });

      if (response) {
        const langCode = response.trim().toLowerCase();
        // Return detected language if valid, otherwise null
        if (langCode !== 'unknown' && langCode.length === 2) {
          return langCode;
        }
      }

      return null;
    } catch (error) {
      this.uiLog.error('Language detection error: ' + error);
      return null;
    }
  }

  /**
   * Determine which languages to use for examples, ordered by probability.
   * Order: detected language (most likely) → English (fallback) → UI language
   */
  private getLanguagesToUse(
    detectedLang: string | null,
    userLang: string,
  ): string[] {
    const langs = new Set<string>();

    // 1. Detected language first (highest probability)
    if (detectedLang) {
      langs.add(detectedLang);
    }

    // 2. English second (universal fallback, coffee industry lingua franca)
    langs.add('en');

    // 3. UI language third (user's preference, may match text)
    langs.add(userLang);

    return Array.from(langs);
  }
}
