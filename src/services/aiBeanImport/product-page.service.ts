import { inject, Service } from '@angular/core';

import { errorSummary } from '../../classes/log/logSummary';
import { productPageText } from '../../stores/beans/product-page-rules';
import { UILog } from '../uiLog';

const TIMEOUT_MS = 10_000;
/** Shop pages are well below; what lies beyond is not read. */
const MAX_BYTES = 3_000_000;

/** Reads the product page of a coffee for the AI import. */
@Service()
export class ProductPageService {
  private readonly uiLog = inject(UILog);

  /**
   * The text of the page; nothing when it cannot be read, which never fails
   * the import. The address may hold tokens of the user, so it is not logged.
   */
  public async read(
    url: string,
    signal?: AbortSignal,
  ): Promise<string | undefined> {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    const timeout = setTimeout(cancel, TIMEOUT_MS);
    signal?.addEventListener('abort', cancel);
    if (signal?.aborted) {
      cancel();
    }
    try {
      const response = await fetch(url, {
        credentials: 'omit',
        signal: controller.signal,
      });
      const type = response.headers.get('Content-Type') ?? '';
      if (!response.ok || !/html/i.test(type)) {
        this.uiLog.log(
          `[Product page] not readable: status ${response.status}`,
        );
        return undefined;
      }
      const text = productPageText(await limitedText(response, type));
      if (text === undefined) {
        this.uiLog.log('[Product page] not readable: hardly any text');
      }
      return text;
    } catch (error) {
      if (!signal?.aborted) {
        this.uiLog.log(`[Product page] not readable: ${errorSummary(error)}`);
      }
      return undefined;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', cancel);
    }
  }
}

/** The start of the body up to the limit, in the character set of the page. */
async function limitedText(response: Response, type: string): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    return '';
  }
  const decoder = decoderOf(type);
  let html = '';
  let bytes = 0;
  while (bytes < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) {
      return html + decoder.decode();
    }
    bytes += value.byteLength;
    html += decoder.decode(value, { stream: true });
  }
  await reader.cancel();
  return html;
}

function decoderOf(type: string): TextDecoder {
  const charset = /charset="?([^\s;"]+)/i.exec(type)?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(charset);
  } catch {
    return new TextDecoder();
  }
}
