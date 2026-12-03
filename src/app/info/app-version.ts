import { Platform } from '@ionic/angular';

import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

import { UILog } from '../../services/uiLog';

export interface AppVersion {
  readonly version: string;
  readonly build: string;
  /** The system, as people write it: iOS, Android. */
  readonly system: string;
}

const SYSTEMS: Readonly<Record<string, string>> = {
  ios: 'iOS',
  android: 'Android',
};

/**
 * The version of the installed app, for Info & help and About. Undefined in
 * the browser, which has none, and when the device cannot name it.
 */
export async function readAppVersion(
  platform: Platform,
  uiLog: UILog,
): Promise<AppVersion | undefined> {
  if (!platform.is('capacitor')) {
    return undefined;
  }
  try {
    const { version, build } = await App.getInfo();
    const system = Capacitor.getPlatform();
    return { version, build, system: SYSTEMS[system] ?? system };
  } catch (error) {
    uiLog.error('About: reading the app version failed', error);
    return undefined;
  }
}
