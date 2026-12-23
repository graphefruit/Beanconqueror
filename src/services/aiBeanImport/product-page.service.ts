import { inject, Service } from '@angular/core';

import { CapacitorHttp, HttpResponse } from '@capacitor/core';

import { errorSummary } from '../../classes/log/logSummary';
import {
  productPageText,
  productPageUrl,
} from '../../stores/beans/product-page-rules';
import { UILog } from '../uiLog';

const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 5;
/** 3 MB as base64. Shop pages are well below; what lies beyond is not read. */
const MAX_BASE64 = 4_000_000;
/** A page names its character set at its start. */
const META_BYTES = 4096;
/** How much of the cleaned product page text is kept in the app log. */
const LOG_TEXT_LIMIT = 1500;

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
    let stop: () => void = () => undefined;
    // The native request cannot be cancelled; its late answer is dropped.
    const stopped = new Promise<never>((_, reject) => {
      stop = () => reject(new DOMException('', 'AbortError'));
    });
    const timeout = setTimeout(stop, TIMEOUT_MS);
    signal?.addEventListener('abort', stop);
    if (signal?.aborted) {
      stop();
    }
    try {
      this.uiLog.log('[Product page] reading');
      const response = await Promise.race([stopped, load(url)]);
      const type = header(response, 'content-type');
      if (response.status !== 200 || !/html/i.test(type)) {
        this.uiLog.log(
          `[Product page] not readable: status ${response.status}`,
        );
        return undefined;
      }
      const text = productPageText(decoded(String(response.data), type));
      if (text === undefined) {
        this.uiLog.log('[Product page] not readable: hardly any text');
      } else {
        this.uiLog.log(`[Product page] read: ${text.length} characters`);
        const preview =
          text.length > LOG_TEXT_LIMIT
            ? `${text.slice(0, LOG_TEXT_LIMIT)}…`
            : text;
        this.uiLog.log(`[Product page] text: ${preview}`);
      }
      return text;
    } catch (error) {
      if (!signal?.aborted) {
        this.uiLog.log(`[Product page] not readable: ${errorSummary(error)}`);
      }
      return undefined;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', stop);
    }
  }
}

/**
 * Not fetch(): on Android a request that fails there is sent again to the
 * host of the app with the address in it. Android also leaves a redirect
 * from http to https to the caller.
 */
async function load(
  url: string,
  redirects = MAX_REDIRECTS,
): Promise<HttpResponse> {
  const response = await request(url);
  const location = header(response, 'location');
  if (response.status < 300 || response.status > 399 || !location) {
    return response;
  }
  const next = productPageUrl(new URL(location, url).href);
  return next && redirects > 0 ? load(next, redirects - 1) : response;
}

/**
 * Sends the native client's own headers first: spoofing a browser User-Agent
 * from a non-browser TLS stack triggers Cloudflare 403 on Shopify shops.
 * Falls back once to the browser User-Agent if a shop refuses the native client.
 */
async function request(url: string): Promise<HttpResponse> {
  const options = {
    url,
    responseType: 'arraybuffer' as const,
    connectTimeout: TIMEOUT_MS,
    readTimeout: TIMEOUT_MS,
  };
  const response = await CapacitorHttp.get(options);
  if (response.status !== 403) {
    return response;
  }
  return CapacitorHttp.get({
    ...options,
    headers: { 'User-Agent': navigator.userAgent },
  });
}

function header(response: HttpResponse, name: string): string {
  const entry = Object.entries(response.headers).find(
    ([key]) => key.toLowerCase() === name,
  );
  return entry?.[1] ?? '';
}

/** The page in the character set of its header, else of its meta tag. */
function decoded(base64: string, type: string): string {
  const data = atob(base64.replace(/\s/g, '').slice(0, MAX_BASE64));
  const charset =
    charsetIn(type) ??
    charsetIn(/<meta[^>]+charset[^>]+/i.exec(data.slice(0, META_BYTES))?.[0]);
  return decoderOf(charset).decode(
    Uint8Array.from(data, (char) => char.charCodeAt(0)),
  );
}

function charsetIn(text: string | undefined): string | undefined {
  return /charset\s*=\s*["']?([^\s;"'>/]+)/i.exec(text ?? '')?.[1];
}

function decoderOf(charset: string | undefined): TextDecoder {
  try {
    return new TextDecoder(charset);
  } catch {
    return new TextDecoder();
  }
}
