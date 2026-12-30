/**
 * Finds machines on the local network, on Android and iOS alike. Those that
 * announce themselves over mDNS are contacted at the announced address first; for
 * the others, and where no announcement led to a machine, every address in the
 * phone's /24 is probed. UDP broadcasts would
 * need Apple's multicast entitlement on iOS.
 */

/** Addresses asked at a time (254 hosts in a few seconds). */
export const WIFI_SCAN_PARALLEL = 32;

/** What a request gets beyond its own timeout before it is given up. */
const GRACE_MS = 1000;

/** A machine that answered. Only what the list shows: never MAC, serial number or Wi-Fi data. */
export interface WifiMachine {
  /** The name of the machine, empty when it gives none. */
  readonly name: string;
  readonly board?: string;
  readonly display?: string;
}

/** Asks one address; null when no machine of the kind looked for answers there. */
export type WifiFinder = (ip: string) => Promise<WifiMachine | null>;

/** .1 to .254 of the own /24 network, without the own device. */
export function subnetCandidates(ownIp: string): string[] {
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
 * The addresses to ask: the network of the phone, or, when the phone does
 * not tell it, the one of the address the method had.
 */
export function searchCandidates(
  ownIp: string | null,
  knownUrl: string,
): string[] {
  const known = /^https?:\/\/([\d.]+)/i.exec(knownUrl)?.[1] ?? '';
  const base = ownIp && ipv4(ownIp) ? ownIp : known;
  if (!ipv4(base)) {
    return [];
  }
  const candidates = subnetCandidates(base);
  return base === known ? [...candidates, known].sort(byIp) : candidates;
}

/** Asks at most 32 addresses at a time and reports each machine as it answers. */
export async function scanSubnet(
  candidates: readonly string[],
  find: WifiFinder,
  options: {
    readonly signal: AbortSignal;
    readonly onFound: (ip: string, machine: WifiMachine) => void;
    readonly onProgress: (done: number) => void;
  },
): Promise<void> {
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < candidates.length && !options.signal.aborted) {
      const ip = candidates[next++];
      const machine = await find(ip).catch(() => null);
      if (options.signal.aborted) {
        return;
      }
      if (machine) {
        options.onFound(ip, machine);
      }
      options.onProgress(++done);
    }
  };
  await Promise.all(
    Array.from(
      { length: Math.min(WIFI_SCAN_PARALLEL, candidates.length) },
      worker,
    ),
  );
}

/**
 * Probes each address from `discover` once per search and reports the machines
 * found. There are only a few, so a failed request is retried once.
 */
export async function probeAnnounced(
  discover: (onAddress: (ip: string) => void) => Promise<void>,
  find: WifiFinder,
  options: {
    readonly signal: AbortSignal;
    readonly onFound: (ip: string, machine: WifiMachine) => void;
  },
): Promise<void> {
  const probes = new Map<string, Promise<void>>();
  const probe = async (ip: string) => {
    const machine = await find(ip)
      .catch(() => find(ip))
      .catch(() => null);
    if (machine && !options.signal.aborted) {
      options.onFound(ip, machine);
    }
  };
  await discover((ip) => {
    if (!options.signal.aborted && !probes.has(ip)) {
      probes.set(ip, probe(ip));
    }
  });
  await Promise.all(probes.values());
}

/**
 * The answer of a read with `timeoutMs`, but never waited for without end: iOS
 * leaves a request without an answer or an error now and then. Not for
 * commands: one given up here may still reach the machine.
 */
export function inTime<T>(answer: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('No answer in time')),
      timeoutMs + GRACE_MS,
    );
  });
  return Promise.race([answer, limit]).finally(() => clearTimeout(timer));
}

function ipv4(text: string): number[] | null {
  const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  const numbers = parts?.slice(1).map(Number);
  return numbers?.every((n) => n <= 255) ? numbers : null;
}

export function byIp(a: string, b: string): number {
  return ipOrder(a) - ipOrder(b);
}

function ipOrder(ip: string): number {
  return ipv4(ip).reduce((sum, part) => sum * 256 + part, 0);
}
