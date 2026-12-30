import { CapacitorHttp, HttpResponse } from '@capacitor/core';

/** What a request gets beyond its timeout before it is given up. */
const GRACE_MS = 1000;

/**
 * GET of an address in the Wi-Fi that always ends: iOS leaves a request
 * without an answer or an error now and then, whatever its own timeout.
 */
export function wifiGet(url: string, timeoutMs: number): Promise<HttpResponse> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('No answer in time')),
      timeoutMs + GRACE_MS,
    );
  });
  const answer = CapacitorHttp.get({
    url,
    connectTimeout: timeoutMs,
    readTimeout: timeoutMs,
  });
  return Promise.race([answer, limit]).finally(() => clearTimeout(timer));
}
