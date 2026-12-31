import { inTime, WifiMachine } from '../wifi-discovery';
import {
  parseSanremoIdInfo,
  parseSanremoName,
  SANREMO_PATH,
} from './sanremo-api';
import {
  SANREMO_HTTP_TIMEOUT_MS,
  sanremoGet,
  sanremoRequest,
} from './sanremo-http';
import { noteYoumodFrame, YOUMOD_NOT_SEEN } from './youmod-telemetry';

/**
 * A Sanremo YOU is told by /api/runtime, as the YOUmod app does it. The
 * official UDP "###discover" needs a UDP plugin on Android and Apple's
 * multicast entitlement on iOS.
 */
const SCAN_TIMEOUT_MS = 800;

/** A Sanremo answers /api/runtime with 200 and its telemetry; a router or printer does not. */
export function isSanremoProbeHit(status: number, data: unknown): boolean {
  if (status !== 200 || !data || typeof data !== 'object') {
    return false;
  }
  const telemetry = data as Record<string, unknown>;
  return (
    typeof telemetry.status === 'number' &&
    (typeof telemetry.tempBoilerCoffe === 'number' ||
      typeof telemetry.pumpPress === 'number')
  );
}

export async function probeSanremoHost(ip: string): Promise<boolean> {
  try {
    const answer = await inTime(
      sanremoRequest(`http://${ip}${SANREMO_PATH.runtime}`, SCAN_TIMEOUT_MS),
      SCAN_TIMEOUT_MS,
    );
    return isSanremoProbeHit(answer.status, answer.data);
  } catch {
    return false;
  }
}

export async function findSanremo(ip: string): Promise<WifiMachine | null> {
  return (await probeSanremoHost(ip)) ? readSanremoInfo(`http://${ip}`) : null;
}

export interface SanremoInfo extends WifiMachine {
  /** The name set on the machine, empty when it gives none. */
  readonly name: string;
  readonly board: string;
  readonly display: string;
  /** The custom firmware YOUmod reports in the runtime. */
  readonly youmod: boolean;
}

/** What a machine tells about itself; what it does not answer stays empty. */
export async function readSanremoInfo(url: string): Promise<SanremoInfo> {
  const read = <T>(path: string, parse: (data: unknown) => T) =>
    inTime(sanremoGet(url, path, parse), SANREMO_HTTP_TIMEOUT_MS);
  const [name, id, youmod] = await Promise.all([
    read(SANREMO_PATH.name, parseSanremoName).catch(() => ''),
    read(SANREMO_PATH.id, parseSanremoIdInfo).catch(() => null),
    read(
      SANREMO_PATH.runtime,
      (data) => noteYoumodFrame(YOUMOD_NOT_SEEN, data).detected,
    ).catch(() => false),
  ]);
  return {
    name,
    board: id?.fwBoard ?? '',
    display: id?.fwDisplay ?? '',
    youmod,
  };
}
