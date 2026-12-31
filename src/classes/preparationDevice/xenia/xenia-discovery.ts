import { CapacitorHttp } from '@capacitor/core';

import { inTime, WifiMachine } from '../wifi-discovery';

/** One value for both timeouts because iOS only supports `connectTimeout`. */
const TIMEOUT_MS = 1500;

/** Recognizes a Xenia by the numeric MA_STATUS in its v2 status, which contains no machine name. */
export async function findXenia(ip: string): Promise<WifiMachine | null> {
  const { status, data } = await inTime(
    CapacitorHttp.get({
      url: `http://${ip}/api/v2/status`,
      connectTimeout: TIMEOUT_MS,
      readTimeout: TIMEOUT_MS,
    }),
    TIMEOUT_MS,
  );
  return status === 200 && isXeniaStatus(data) ? { name: '' } : null;
}

function isXeniaStatus(data: unknown): boolean {
  return (
    !!data &&
    typeof data === 'object' &&
    'MA_STATUS' in data &&
    typeof data.MA_STATUS === 'number'
  );
}
