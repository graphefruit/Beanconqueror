import { WifiMachine } from '../wifi-discovery';
import { wifiGet } from '../wifi-get';

/**
 * Its web server hands the request on to the backend, so it gets more time
 * than a microcontroller. One value for both: iOS only knows `connectTimeout`.
 */
const TIMEOUT_MS = 1500;

/**
 * A Meticulous tells who it is without being paired. Of that only the name is
 * taken: the host name would carry the serial number.
 */
export async function findMeticulous(ip: string): Promise<WifiMachine | null> {
  const { status, data } = await wifiGet(
    `http://${ip}/api/v1/machine`,
    TIMEOUT_MS,
  );
  const name = status === 200 ? meticulousName(data) : undefined;
  return name ? { name } : null;
}

/** All its versions sent a serial number and a name that begins with "Meticulous". */
function meticulousName(data: unknown): string | undefined {
  if (!data || typeof data !== 'object' || !('serial' in data)) {
    return undefined;
  }
  const { name } = data as { name?: unknown };
  return typeof name === 'string' && /^meticulous/i.test(name)
    ? name
    : undefined;
}
