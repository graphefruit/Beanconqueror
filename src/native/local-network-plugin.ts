import {
  Capacitor,
  PluginListenerHandle,
  registerPlugin,
} from '@capacitor/core';

/** LocalNetworkPlugin (Android) and AppDelegate.swift (iOS). */
export interface LocalNetworkPlugin {
  /** The private IPv4 address of the phone in its Wi-Fi; none without one. */
  wifiAddress(): Promise<{ address?: string | null }>;
  /**
   * Searches the local network for a few seconds and emits `serviceFound` for
   * each mDNS service of `type`, e.g. `_http._tcp`. iOS finds only types listed
   * under NSBonjourServices in Info.plist.
   */
  findServices(options: { type: string }): Promise<void>;
  addListener(
    event: 'serviceFound',
    listener: (service: { address: string }) => void,
  ): Promise<PluginListenerHandle>;
  /** Android only, as the rest: what stands between the app and `host`. */
  access(options: { host: string }): Promise<NetworkAccess>;
  /** Shows the question of Android, where it still shows one. */
  requestAccess(): Promise<NetworkAccess>;
  /** The page of the app in the system settings; resolves once the user is back. */
  openSettings(): Promise<void>;
}

export interface NetworkAccess {
  /** `free`: allowed, or no permission needed for it. `denied`: Android asks no more. */
  readonly state: 'free' | 'unasked' | 'refused' | 'denied';
  /** Android allows it without a question, as the user has allowed Bluetooth. */
  readonly silent: boolean;
}

export const LocalNetwork = registerPlugin<LocalNetworkPlugin>('LocalNetwork');

/** Null in the browser and when the phone is in no Wi-Fi or cannot tell. */
export async function wifiAddress(
  plugin: Pick<LocalNetworkPlugin, 'wifiAddress'> = LocalNetwork,
  native = Capacitor.isNativePlatform(),
): Promise<string | null> {
  if (!native) {
    return null;
  }
  try {
    return (await plugin.wifiAddress()).address ?? null;
  } catch {
    return null;
  }
}

/** Reports the address of each `type` service on the local network; resolves when the search ends. */
export async function discoverServices(
  type: string,
  onFound: (ip: string) => void,
  plugin: Pick<
    LocalNetworkPlugin,
    'findServices' | 'addListener'
  > = LocalNetwork,
  native = Capacitor.isNativePlatform(),
): Promise<void> {
  if (!native) {
    return;
  }
  const listener = await plugin.addListener('serviceFound', ({ address }) =>
    onFound(address),
  );
  try {
    await plugin.findServices({ type });
  } catch {
    // If the search is unavailable or fails, nothing is found and the user
    // types the address instead.
  } finally {
    await listener.remove();
  }
}
