import {
  parseSanremoIdInfo,
  parseSanremoName,
  SANREMO_PATH,
} from './sanremo-api';
import { sanremoGet, sanremoRequest } from './sanremo-http';
import { noteYoumodFrame, YOUMOD_NOT_SEEN } from './youmod-telemetry';

/**
 * Finding a Sanremo YOU in the Wi-Fi: the /24 network of the phone is
 * probed like the YOUmod app does, /api/runtime with status 200 and
 * telemetry, on Android and iOS alike. The official UDP "###discover" needs
 * a UDP plugin on Android and Apple's multicast entitlement on iOS; the
 * probe finds the same machines without either. From a machine only its
 * name, versions and whether YOUmod reports are taken, never MAC, serial
 * number or Wi-Fi data.
 */

/** Probes at a time and per probe, as in the YOUmod app (254 hosts in a few seconds). */
export const SANREMO_SCAN_PARALLEL = 32;
export const SANREMO_SCAN_TIMEOUT_MS = 800;

/** .1 to .254 of the own /24 network, without the own device. */
export function sanremoSubnetCandidates(ownIp: string): string[] {
  const parts = ipv4(ownIp);
  if (!parts) {
    return [];
  }
  const prefix = `${parts[0]}.${parts[1]}.${parts[2]}.`;
  const candidates: string[] = [];
  for (let host = 1; host <= 254; host++) {
    if (host !== parts[3]) {
      candidates.push(prefix + host);
    }
  }
  return candidates;
}

/**
 * The addresses to probe: the network of the phone, or, when the phone does
 * not tell it, the one of the address the method had.
 */
export function sanremoSearchCandidates(
  ownIp: string | null,
  knownUrl: string,
): string[] {
  const known = /^https?:\/\/([\d.]+)/i.exec(knownUrl)?.[1] ?? '';
  const base = ownIp && ipv4(ownIp) ? ownIp : known;
  if (!ipv4(base)) {
    return [];
  }
  const candidates = sanremoSubnetCandidates(base);
  return base === known ? [...candidates, known].sort(byIp) : candidates;
}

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

export async function probeSanremoHost(
  ip: string,
  timeoutMs = SANREMO_SCAN_TIMEOUT_MS,
): Promise<boolean> {
  try {
    const answer = await sanremoRequest(
      `http://${ip}${SANREMO_PATH.runtime}`,
      timeoutMs,
    );
    return isSanremoProbeHit(answer.status, answer.data);
  } catch {
    return false;
  }
}

/** Probes at most 32 addresses at a time; returns the machines in address order. */
export async function scanSanremoSubnet(
  candidates: readonly string[],
  probe: (ip: string) => Promise<boolean>,
  options: {
    readonly signal?: AbortSignal;
    readonly onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<string[]> {
  const found: string[] = [];
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < candidates.length && !options.signal?.aborted) {
      const ip = candidates[next++];
      const hit = await probe(ip).catch(() => false);
      if (hit) {
        found.push(ip);
      }
      options.onProgress?.(++done, candidates.length);
    }
  };
  await Promise.all(
    Array.from(
      { length: Math.min(SANREMO_SCAN_PARALLEL, candidates.length) },
      worker,
    ),
  );
  return found.sort(byIp);
}

export interface SanremoInfo {
  /** The name set on the machine, empty when it gives none. */
  readonly name: string;
  readonly board: string;
  readonly display: string;
  /** The custom firmware YOUmod reports in the runtime. */
  readonly youmod: boolean;
}

/** What a machine tells about itself; what it does not answer stays empty. */
export async function readSanremoInfo(url: string): Promise<SanremoInfo> {
  const [name, id, youmod] = await Promise.all([
    sanremoGet(url, SANREMO_PATH.name, parseSanremoName).catch(() => ''),
    sanremoGet(url, SANREMO_PATH.id, parseSanremoIdInfo).catch(() => null),
    sanremoGet(
      url,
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

function ipv4(text: string): number[] | null {
  const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  const numbers = parts?.slice(1).map(Number);
  return numbers?.every((n) => n <= 255) ? numbers : null;
}

function byIp(a: string, b: string): number {
  return ipOrder(a) - ipOrder(b);
}

function ipOrder(ip: string): number {
  return ipv4(ip).reduce((sum, part) => sum * 256 + part, 0);
}
