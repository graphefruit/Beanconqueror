import { Capacitor, registerPlugin } from '@capacitor/core';

/** LocalNetworkPlugin (Android) and AppDelegate.swift (iOS). */
export interface LocalNetworkPlugin {
  /** The private IPv4 address of the phone in its Wi-Fi; none without one. */
  wifiAddress(): Promise<{ address?: string | null }>;
}

const LocalNetwork = registerPlugin<LocalNetworkPlugin>('LocalNetwork');

/** Null in the browser and when the phone is in no Wi-Fi or cannot tell. */
export async function wifiAddress(
  plugin: LocalNetworkPlugin = LocalNetwork,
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
