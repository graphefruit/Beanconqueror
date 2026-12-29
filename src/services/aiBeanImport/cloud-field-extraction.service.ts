import { inject, Service } from '@angular/core';

import { Bean, createEmptyBeanInformation } from '../../classes/bean/bean';
import { textSummary } from '../../classes/log/logSummary';
import {
  buildCloudExtractionPrompt,
  buildCloudLabelAndPagePrompt,
  buildCloudPagePrompt,
  CLOUD_BEAN_IMPORT_SYSTEM_INSTRUCTIONS,
} from '../../data/ai-import/ai-cloud-prompt';
import BEAN_TRACKING from '../../data/tracking/beanTracking';
import { BEAN_ROASTING_TYPE_ENUM } from '../../enums/beans/beanRoastingType';
import { BEAN_MIX_ENUM } from '../../enums/beans/mix';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import type { ProductPageResult } from '../../stores/beans/bean-ai-import-rules';
import { LocalNetworkAccess } from '../local-network-access.service';
import { UIAnalytics } from '../uiAnalytics';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';
import { beanAnswer } from './bean-answer';
import { constructBeanFromExtractedData } from './bean-construction.service';
import {
  OriginFieldsResult,
  TopLevelFieldsResult,
} from './bean-extraction-types';
import {
  BeanSource,
  hasBeanValue,
  mergeBeanSources,
} from './bean-source-merge';
import {
  CloudLLMConfig,
  CloudLLMDiagnosticEvent,
  CloudLLMDiagnosticHandler,
  sendCloudLLMPrompt,
} from './cloud-llm-communication.service';
import { isNullLikeValue } from './llm-communication.service';
import { parseWeightToGrams } from './weight-parsing';

// Orchestrates cloud LLM-based extraction of all bean fields from OCR text.
@Service()
export class CloudFieldExtractionService {
  private uiSettingsStorage = inject(UISettingsStorage, { optional: true });
  private uiLog = inject(UILog, { optional: true });
  private uiAnalytics = inject(UIAnalytics, { optional: true });
  private readonly network = inject(LocalNetworkAccess);

  /**
   * Extract all bean fields from OCR text using a cloud LLM.
   *
   * Returns a fallback empty Bean on any failure so the user can
   * still manually fill in fields rather than losing their captured photos.
   *
   * @param ocrText Layout-enriched OCR text from the label
   * @param config  Optional cloud LLM config; defaults to current settings
   * @param logger  Optional logger; defaults to injected UILog
   * @param signal  Cancels the request to the provider
   */
  public async extractAllFields(
    ocrText: string,
    config?: CloudLLMConfig,
    logger?: { log(msg: string): void },
    signal?: AbortSignal,
  ): Promise<Bean> {
    const parsed = await this.ask(
      (appendix) => buildCloudExtractionPrompt(ocrText, appendix),
      config,
      logger,
      signal,
    );
    const { topLevel, origin } = this.mapSource(parsed);
    return constructBeanFromExtractedData(topLevel, origin);
  }

  /**
   * Extract all bean fields from a product page alone (no photos); nothing
   * when the page shows no coffee.
   */
  public async extractFromPage(
    pageText: string,
    signal?: AbortSignal,
  ): Promise<Bean | undefined> {
    const answer = await this.ask(
      (appendix) => buildCloudPagePrompt(pageText, appendix),
      undefined,
      undefined,
      signal,
    );
    const source = this.mapPage(answer);
    if (!source) {
      return undefined;
    }
    delete source.topLevel.roastingDate;
    return constructBeanFromExtractedData(source.topLevel, source.origin);
  }

  /**
   * Extract the fields from the label and the product page in one request.
   * A page the model left out of its answer does not count, nor does one it
   * found no coffee on.
   */
  public async extractFromLabelAndPage(
    ocrText: string,
    pageText: string,
    signal?: AbortSignal,
  ): Promise<{ bean: Bean; page: ProductPageResult }> {
    const answer = await this.ask(
      (appendix) => buildCloudLabelAndPagePrompt(ocrText, pageText, appendix),
      undefined,
      undefined,
      signal,
    );
    const label = this.mapSource(answer.label ?? answer);
    if (!answer.label) {
      // Fields without their source: the date may be one of the page.
      delete label.topLevel.roastingDate;
    }
    const page = this.mapPage(answer.website);
    const { topLevel, origin } = page ? mergeBeanSources(label, page) : label;
    return {
      bean: constructBeanFromExtractedData(topLevel, origin),
      page: page ? 'read' : 'unreadable',
    };
  }

  /** Sends the prompt to the provider and reads the JSON of its answer. */
  private async ask(
    prompt: (appendix: string) => string,
    config: CloudLLMConfig | undefined,
    logger: { log(msg: string): void } | undefined,
    signal: AbortSignal | undefined,
  ): Promise<Record<string, unknown>> {
    const log = logger ?? this.uiLog ?? { log: () => {} };
    const settings = this.uiSettingsStorage?.getSettings();

    // 1. Build config from settings if not provided
    if (!config) {
      if (settings === undefined) {
        throw new Error('Cloud LLM settings are unavailable');
      }
      config = {
        provider: settings.ai_provider,
        apiKey: settings.cloud_ai_api_key,
        model: settings.cloud_ai_model,
        baseUrl: settings.cloud_ai_base_url || undefined,
      };
    }

    // 2. Build prompt
    const userPrompt = prompt(settings?.cloud_ai_prompt_appendix ?? '');

    // 3. Send to cloud LLM — throws on API errors, timeouts, network failures
    log.log('[Cloud LLM] model: ' + config.model);
    log.log('[Cloud LLM] prompt: ' + textSummary(userPrompt));

    if (!(await this.network.allowedOrTold(config.baseUrl, 'always'))) {
      throw new Error('No access to the local network');
    }
    const response = await sendCloudLLMPrompt(
      config,
      [
        { role: 'system', content: CLOUD_BEAN_IMPORT_SYSTEM_INSTRUCTIONS },
        { role: 'user', content: userPrompt },
      ],
      this.createDiagnosticHandler(log),
      signal,
    );

    log.log('[Cloud LLM] response: ' + textSummary(response.content));
    if (response.usage) {
      log.log(
        `Token usage: ${response.usage.prompt_tokens} prompt, ${response.usage.completion_tokens} completion`,
      );
    }

    // 4. Parse JSON from response (handle potential markdown wrapping)
    // LLM response is unvalidated — all field access below is defensive
    const answer = beanAnswer(response.content);
    if (!answer) {
      throw new Error('Failed to parse JSON from cloud LLM response');
    }

    return answer;
  }

  private mapSource(parsed: unknown): BeanSource {
    return {
      topLevel: this.mapTopLevelFields(parsed),
      origin: this.mapOriginFields(parsed),
    };
  }

  /** What the answer says about the product page; nothing without any value. */
  private mapPage(website: unknown): BeanSource | undefined {
    if (website === null || typeof website !== 'object') {
      return undefined;
    }
    const page = this.mapSource(website);
    this.uiLog?.log(
      `[Product page] extracted: ${filledFields(page) || 'nothing'}`,
    );
    return hasBeanValue(page) ? page : undefined;
  }

  private createDiagnosticHandler(logger: {
    log(msg: string): void;
  }): CloudLLMDiagnosticHandler {
    const uiAnalytics = this.uiAnalytics;

    return (event) => {
      if (event.type === 'temperature_fallback_started') {
        logger.log(
          '[Cloud LLM] Temperature rejected; retrying without temperature',
        );
      }

      uiAnalytics?.trackEvent(
        this.categoryForDiagnostic(event),
        event.provider,
        event.model,
      );
    };
  }

  private categoryForDiagnostic(event: CloudLLMDiagnosticEvent): string {
    return event.type === 'request_started'
      ? BEAN_TRACKING.CATEGORIES.AI_IMPORT_MODEL_USAGE
      : BEAN_TRACKING.CATEGORIES.AI_IMPORT_TEMPERATURE_FALLBACK;
  }

  /**
   * Map the parsed JSON response to TopLevelFieldsResult.
   * Uses isNullLikeValue to strip NOT_FOUND/null/unknown responses.
   */
  private mapTopLevelFields(parsed: unknown): TopLevelFieldsResult {
    const rec = parsed as Record<string, unknown>;
    const result: TopLevelFieldsResult = {
      name: '',
      roaster: '',
      weight: 0,
    };

    // Name
    if (!isNullLikeValue(rec.name as string)) {
      result.name = String(rec.name).trim();
    }

    // Roaster
    if (!isNullLikeValue(rec.roaster as string)) {
      result.roaster = String(rec.roaster).trim();
    }

    // Weight — JSON returns "250g", "1kg", "12oz" etc.; parse to grams
    if (rec.weight !== null) {
      if (typeof rec.weight === 'number') {
        result.weight = rec.weight;
      } else if (!isNullLikeValue(String(rec.weight))) {
        result.weight = parseWeightToGrams(String(rec.weight)) ?? 0;
      }
    }

    // Bean roasting type — map "FILTER"/"ESPRESSO"/"OMNI" to enum
    if (!isNullLikeValue(rec.bean_roasting_type as string)) {
      result.bean_roasting_type = this.mapRoastingType(
        String(rec.bean_roasting_type).trim(),
      );
    }

    // Aromatics
    if (!isNullLikeValue(rec.aromatics as string)) {
      result.aromatics = String(rec.aromatics).trim();
    }

    // Note
    result.note = this.mapNote(rec.note);

    // Decaffeinated — JSON returns boolean true/false
    if (rec.decaffeinated === true || rec.decaffeinated === false) {
      result.decaffeinated = rec.decaffeinated;
    } else if (
      rec.decaffeinated !== undefined &&
      rec.decaffeinated !== null &&
      !isNullLikeValue(String(rec.decaffeinated))
    ) {
      result.decaffeinated = String(rec.decaffeinated).toLowerCase() === 'true';
    }

    // Cupping points — JSON returns a number
    if (rec.cupping_points !== null) {
      if (typeof rec.cupping_points === 'number') {
        result.cupping_points = rec.cupping_points;
      } else if (!isNullLikeValue(String(rec.cupping_points))) {
        const points = parseFloat(String(rec.cupping_points));
        if (!isNaN(points)) {
          result.cupping_points = points;
        }
      }
    }

    // Roasting date — JSON returns "YYYY-MM-DD"
    if (!isNullLikeValue(rec.roasting_date as string)) {
      result.roastingDate = String(rec.roasting_date).trim();
    }

    return result;
  }

  /** The note as one text; some models answer with a list of its paragraphs. */
  private mapNote(note: unknown): string | undefined {
    const parts: unknown[] = Array.isArray(note) ? note : [note];
    const paragraphs = parts
      .filter((part) => typeof part === 'string')
      .filter((part) => !isNullLikeValue(part));
    return paragraphs.length > 0
      ? paragraphs.map((part) => part.trim()).join('\n\n')
      : undefined;
  }

  /**
   * Map the parsed JSON response to OriginFieldsResult.
   * Maps bean_mix and origins array to the shared types.
   */
  private mapOriginFields(parsed: unknown): OriginFieldsResult {
    const rec = parsed as Record<string, unknown>;
    const result: OriginFieldsResult = {
      beanMix: BEAN_MIX_ENUM.UNKNOWN,
      bean_information: [],
    };

    // Bean mix — map "SINGLE_ORIGIN"/"BLEND" to enum
    if (!isNullLikeValue(rec.bean_mix as string)) {
      result.beanMix = this.mapBeanMix(String(rec.bean_mix).trim());
    }

    // Origins — each entry maps to an IBeanInformation
    if (Array.isArray(rec.origins)) {
      result.bean_information = rec.origins
        .filter((origin) => origin !== null && typeof origin === 'object')
        .map((origin) => this.mapOrigin(origin));
    }

    return result;
  }

  /**
   * Map a single origin object from JSON to IBeanInformation.
   */
  private mapOrigin(origin: unknown): IBeanInformation {
    const rec = origin as Record<string, unknown>;
    const info = createEmptyBeanInformation();

    if (!isNullLikeValue(rec.country as string)) {
      info.country = String(rec.country).trim();
    }
    if (!isNullLikeValue(rec.region as string)) {
      info.region = String(rec.region).trim();
    }
    if (!isNullLikeValue(rec.variety as string)) {
      info.variety = String(rec.variety).trim();
    }
    if (!isNullLikeValue(rec.processing as string)) {
      info.processing = String(rec.processing).trim();
    }
    if (!isNullLikeValue(rec.elevation as string)) {
      info.elevation = String(rec.elevation).trim();
    }
    if (!isNullLikeValue(rec.farm as string)) {
      info.farm = String(rec.farm).trim();
    }
    if (!isNullLikeValue(rec.farmer as string)) {
      info.farmer = String(rec.farmer).trim();
    }

    // Percentage — handle numeric or string "60%"
    if (rec.percentage !== null) {
      if (typeof rec.percentage === 'number') {
        info.percentage = rec.percentage;
      } else if (!isNullLikeValue(String(rec.percentage))) {
        const pct = parseFloat(String(rec.percentage).replace('%', ''));
        if (!isNaN(pct)) {
          info.percentage = pct;
        }
      }
    }

    return info;
  }

  /**
   * Map roasting type string from JSON to BEAN_ROASTING_TYPE_ENUM.
   */
  private mapRoastingType(value: string): BEAN_ROASTING_TYPE_ENUM {
    switch (value.toUpperCase()) {
      case 'FILTER':
        return BEAN_ROASTING_TYPE_ENUM.FILTER;
      case 'ESPRESSO':
        return BEAN_ROASTING_TYPE_ENUM.ESPRESSO;
      case 'OMNI':
        return BEAN_ROASTING_TYPE_ENUM.OMNI;
      default:
        return BEAN_ROASTING_TYPE_ENUM.UNKNOWN;
    }
  }

  /**
   * Map bean mix string from JSON to BEAN_MIX_ENUM.
   */
  private mapBeanMix(value: string): BEAN_MIX_ENUM {
    switch (value.toUpperCase()) {
      case 'SINGLE_ORIGIN':
        return BEAN_MIX_ENUM.SINGLE_ORIGIN;
      case 'BLEND':
        return BEAN_MIX_ENUM.BLEND;
      default:
        return BEAN_MIX_ENUM.UNKNOWN;
    }
  }
}

/** The names of the filled fields, for the app log: the values stay out of it. */
function filledFields({ topLevel, origin }: BeanSource): string {
  return [topLevel, ...origin.bean_information]
    .flatMap((fields) => Object.entries(fields))
    .filter(([, value]) => !!value)
    .map(([name]) => name)
    .join(', ');
}
