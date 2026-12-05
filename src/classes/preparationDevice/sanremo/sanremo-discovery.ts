import { SANREMO_PATH } from './sanremo-api';
import { sanremoRequest } from './sanremo-http';

/**
 * Finding a Sanremo YOU in the Wi-Fi. The official way is a UDP broadcast
 * of "###discover" to x.x.x.255:1025 (Android; iOS needs Apple's multicast
 * entitlement). The reply format is not documented, so a reply only makes
 * its sender a candidate, and only a name is taken from a JSON reply, never
 * MAC, serial number or Wi-Fi data. Without UDP the /24 network is probed
 * like the YOUmod app does: /api/runtime with status 200 and telemetry.
 */

export const SANREMO_DISCOVER_MESSAGE = '###discover';
export const SANREMO_DISCOVER_PORT = 1025;
/** Probes at a time and per probe, as in the YOUmod app (254 hosts in a few seconds). */
export const SANREMO_SCAN_PARALLEL = 32;
export const SANREMO_SCAN_TIMEOUT_MS = 800;

/** The UDP plugin of the platform; not part of the app yet. */
export interface SanremoUdpTransport {
  broadcast(
    address: string,
    port: number,
    message: string,
    listenMs: number,
  ): Promise<readonly { address: string; message: string }[]>;
}

export interface SanremoDiscoveryHit {
  readonly ip: string;
  /** Empty when the reply carries no name. */
  readonly name: string;
}

export function sanremoBroadcastAddress(ownIp: string): string | null {
  const parts = ipv4(ownIp);
  return parts ? `${parts[0]}.${parts[1]}.${parts[2]}.255` : null;
}

export function sanremoDiscoverHit(reply: {
  address: string;
  message: string;
}): SanremoDiscoveryHit | null {
  if (!ipv4(reply.address)) {
    return null;
  }
  let name = '';
  try {
    const parsed: unknown = JSON.parse(reply.message);
    const value = (parsed as { name?: unknown } | null)?.name;
    name = typeof value === 'string' ? value : '';
  } catch {
    // A reply that is no JSON still names its sender.
  }
  return { ip: reply.address, name };
}

/** Each machine once, in address order; nothing without an own IPv4 address. */
export async function discoverSanremoByUdp(
  transport: SanremoUdpTransport,
  ownIp: string,
  listenMs: number,
): Promise<SanremoDiscoveryHit[]> {
  const broadcast = sanremoBroadcastAddress(ownIp);
  if (!broadcast) {
    return [];
  }
  const replies = await transport.broadcast(
    broadcast,
    SANREMO_DISCOVER_PORT,
    SANREMO_DISCOVER_MESSAGE,
    listenMs,
  );
  const hits = new Map<string, SanremoDiscoveryHit>();
  for (const reply of replies) {
    const hit = sanremoDiscoverHit(reply);
    if (hit && !hits.get(hit.ip)?.name) {
      hits.set(hit.ip, hit);
    }
  }
  return [...hits.values()].sort((a, b) => ipOrder(a.ip) - ipOrder(b.ip));
}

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
  return found.sort((a, b) => ipOrder(a) - ipOrder(b));
}

function ipv4(text: string): number[] | null {
  const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  const numbers = parts?.slice(1).map(Number);
  return numbers?.every((n) => n <= 255) ? numbers : null;
}

function ipOrder(ip: string): number {
  return ipv4(ip).reduce((sum, part) => sum * 256 + part, 0);
}
