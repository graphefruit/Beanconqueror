import { Capacitor, registerPlugin } from '@capacitor/core';

/** LocalNetworkPlugin (Android) and AppDelegate.swift (iOS). */
export interface LocalNetworkPlugin {
  /** The private IPv4 address of the phone in its Wi-Fi; none without one. */
  wifiAddress(): Promise<{ address?: string | null }>;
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
