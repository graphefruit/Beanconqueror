import { CapacitorHttp } from '@capacitor/core';

import { SanremoApiError } from './sanremo-api';

/** A machine on the local network answers within milliseconds; the YOUmod app waits 2 s. */
export const SANREMO_HTTP_TIMEOUT_MS = 2000;

export interface SanremoAnswer {
  readonly status: number;
  readonly data: unknown;
}

/** Any answer with its status; only a machine that cannot be reached throws (UNREACHABLE). */
export async function sanremoRequest(
  url: string,
  timeoutMs: number,
): Promise<SanremoAnswer> {
  try {
    const response = await CapacitorHttp.get({
      url,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
    });
    return { status: response.status, data: json(response.data) };
  } catch (error) {
    throw new SanremoApiError(
      'UNREACHABLE',
      error instanceof Error ? error.message : String(error),
    );
  }
}

/** Only a 2xx answer counts; `parse` turns the answer into the value or throws. */
export async function sanremoGet<T>(
  baseUrl: string,
  path: string,
  parse: (data: unknown) => T,
  timeoutMs = SANREMO_HTTP_TIMEOUT_MS,
): Promise<T> {
  const answer = await sanremoRequest(baseUrl + path, timeoutMs);
  if (answer.status < 200 || answer.status > 299) {
    throw new SanremoApiError('HTTP_STATUS', String(answer.status));
  }
  return parse(answer.data);
}

/**
 * The module does not always send a JSON content type, and its scheduler
 * answer carries a trailing comma (`"ecoMode":0,}`); text that is no JSON
 * even without it stays text.
 */
function json(data: unknown): unknown {
  if (typeof data !== 'string') {
    return data;
  }
  for (const text of [data, data.replace(/,\s*([}\]])/g, '$1')]) {
    try {
      return JSON.parse(text);
    } catch {
      // Tried as it came; next without trailing commas.
    }
  }
  return data;
}
