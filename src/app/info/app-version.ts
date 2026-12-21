import { Platform } from '@ionic/angular';

import { App } from '@capacitor/app';
import { AppLauncher } from '@capacitor/app-launcher';
import { Capacitor } from '@capacitor/core';

import type { UIAlert } from '../../services/uiAlert';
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

/** The address of the support. */
const SUPPORT_EMAIL = 'info@beanconqueror.com';

/**
 * A mail to the support with the version and the system in the subject, so
 * the first answer need not ask for them. Nothing else about the device.
 */
export function supportMailUrl(app: AppVersion | undefined): string {
  const subject =
    app === undefined
      ? 'BeanConqueror'
      : `BeanConqueror ${app.version} (${app.build}) · ${app.system}`;
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`;
}

/** Opens the mail app with `url`; without one, says where to write instead. */
export async function openSupportMail(
  url: string,
  uiLog: UILog,
  uiAlert: UIAlert,
): Promise<void> {
  try {
    const { completed } = await AppLauncher.openUrl({ url });
    if (completed === false) {
      throw new Error('No app opened the mail');
    }
  } catch (error) {
    uiLog.error('Support: opening the mail failed', error);
    await uiAlert.showMessage(
      'INFO_HELP.EMAIL_SUPPORT_FAILED',
      undefined,
      undefined,
      true,
    );
  }
}
