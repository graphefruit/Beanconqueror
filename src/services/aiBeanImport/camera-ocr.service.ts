import { inject, Service } from '@angular/core';

import {
  TextDetectionResult,
  TextRecognition,
} from '@beanconqueror/text-recognition';

import { OCR_MAX_IMAGE_EDGE } from '../../data/ai-import/ai-import-constants';
import { UIFileHelper } from '../uiFileHelper';
import { UILog } from '../uiLog';
import { downscaleBase64Image, rotateBase64Image } from './image-rotation';
import { toTextDetectionResult } from './text-detection';

/**
 * Result of multi-pass OCR on a single image.
 * The primary result (0°) is always present.
 * Rotated results (90°/270°) are only present when they found text.
 */
export interface MultiPassOcrResult {
  /** OCR result from the original (0°) image */
  primary: TextDetectionResult;
  /** OCR results from rotated passes (90°, 270°) — only those that found text */
  rotated: TextDetectionResult[];
}

export interface MultiPhotoOcrResult {
  ocrResults: MultiPassOcrResult[];
  rawTexts: string[];
}

/**
 * Combine all text from a multi-pass OCR result (primary + rotated passes).
 */
export function collectRawText(result: MultiPassOcrResult): string {
  return [result.primary.text, ...result.rotated.map((r) => r.text)]
    .filter((t) => t.trim())
    .join('\n');
}

@Service()
export class CameraOcrService {
  private readonly uiLog = inject(UILog);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly textRecognition = TextRecognition;

  /**
   * Run OCR on multiple photo files.
   * Returns only photos that produced text.
   */
  async ocrFromPhotoPaths(photoPaths: string[]): Promise<MultiPhotoOcrResult> {
    const ocrResults: MultiPassOcrResult[] = [];
    const rawTexts: string[] = [];

    for (let i = 0; i < photoPaths.length; i++) {
      const photoPath = photoPaths[i];

      let base64: string;
      try {
        base64 = await this.uiFileHelper.readInternalFileAsBase64(photoPath);
      } catch (readError: unknown) {
        const msg =
          readError instanceof Error ? readError.message : String(readError);
        this.uiLog.error(
          `CameraOcr: Failed to read photo ${i + 1} at path ${photoPath}: ${msg}`,
        );
        continue;
      }

      if (!base64 || base64.length < 1000) {
        this.uiLog.error(
          `CameraOcr: Photo ${i + 1} has suspiciously short base64 (${base64?.length || 0} chars), skipping`,
        );
        continue;
      }

      try {
        const ocrResult = await this.ocrWithRotations(base64);

        const rawText = collectRawText(ocrResult);
        if (rawText) {
          ocrResults.push(ocrResult);
          rawTexts.push(rawText);
        } else {
          this.uiLog.log(`CameraOcr: Photo ${i + 1} had no text`);
        }
      } catch (ocrError: unknown) {
        const msg =
          ocrError instanceof Error ? ocrError.message : String(ocrError);
        this.uiLog.error(`CameraOcr: OCR failed for photo ${i + 1}: ${msg}`);
        continue;
      }
    }

    return { ocrResults, rawTexts };
  }

  /**
   * Run OCR on a base64 image at 0°, 90°, and 270°.
   * Returns the primary (0°) result and any rotated results that found text.
   */
  private async ocrWithRotations(base64: string): Promise<MultiPassOcrResult> {
    const image = await downscaleBase64Image(base64, OCR_MAX_IMAGE_EDGE);
    const primary = await this.detectText(image);

    const rotated: TextDetectionResult[] = [];

    // Rotated passes — only if primary succeeded (image is valid)
    for (const degrees of [90, 270] as const) {
      try {
        const result = await this.detectText(
          await rotateBase64Image(image, degrees),
        );
        if (result.text.trim() !== '') {
          rotated.push(result);
        }
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        this.uiLog.error(`CameraOcr: Rotated ${degrees}° pass failed: ${msg}`);
      }
    }

    return { primary, rotated };
  }

  private async detectText(base64Image: string): Promise<TextDetectionResult> {
    return toTextDetectionResult(
      await this.textRecognition.detectText({ base64Image }),
    );
  }

  /**
   * Delete temporary photo files.
   */
  async cleanupPhotos(photoPaths: string[]): Promise<void> {
    for (const path of photoPaths) {
      try {
        await this.uiFileHelper.deleteInternalFile(path);
      } catch (e) {
        this.uiLog.error('CameraOcr: Failed to delete temp photo: ' + e);
      }
    }
  }
}
