import { inject, InjectionToken, Injector, Service } from '@angular/core';

import { AppLauncher } from '@capacitor/app-launcher';
import { Capacitor } from '@capacitor/core';

import {
  LocalNetwork,
  LocalNetworkPlugin,
} from '../native/local-network-plugin';
import { UIAlert } from './uiAlert';
import { UILog } from './uiLog';

/** The plugin, replaced in tests. */
export const LOCAL_NETWORK = new InjectionToken('LocalNetwork', {
  // No plugin itself: it answers to every name, also to the ngOnDestroy Angular looks for.
  factory: (): Pick<LocalNetworkPlugin, 'access' | 'requestAccess'> & {
    openSettings(): Promise<boolean>;
  } => ({
    access: (options) => LocalNetwork.access(options),
    requestAccess: () => LocalNetwork.requestAccess(),
    openSettings: async () => {
      if (Capacitor.getPlatform() === 'ios') {
        return (await AppLauncher.openUrl({ url: 'app-settings:' })).completed;
      }
      await LocalNetwork.openSettings();
      return true;
    },
  }),
});

/**
 * `unasked`: ask only a user who was never asked, for what the app does by
 * itself. `always`: the user has just asked for the connection.
 */
export type AskForAccess = 'unasked' | 'always';

/**
 * From Android 17 on an app may talk to the Wi-Fi around the phone only once
 * the user allows it; without that, a connection just gets no answer. Ask here
 * before the first request to an address the user has set up. iOS asks by
 * itself, and other addresses and older versions need no permission.
 */
@Service()
export class LocalNetworkAccess {
  // Taken when there is something to say: most of who asks here never says anything.
  private readonly injector = inject(Injector);
  private readonly uiLog = inject(UILog);
  private readonly plugin = inject(LOCAL_NETWORK);
  /** Android shows one question at a time. */
  private asking: Promise<unknown> = Promise.resolve();

  /** False only on Android: elsewhere no answer has to be waited for. */
  public readonly needed = Capacitor.getPlatform() === 'android';

  /**
   * Whether the app may talk to `url`; explains and asks where Android wants
   * that. Once it is no longer `wanted`, nothing is asked: a question must not
   * cover a running shot.
   */
  public allowed(
    url: string | undefined,
    ask: AskForAccess,
    wanted = () => true,
  ): Promise<boolean> {
    const host = this.needed ? hostOf(url) : '';
    if (host === '') {
      return Promise.resolve(true);
    }
    const answer = this.asking.then(() => this.askFor(host, ask, wanted));
    this.asking = answer;
    return answer;
  }

  /** As allowed(), and tells the user of a refusal, with the way to the settings. */
  public async allowedOrTold(
    url: string | undefined,
    ask: AskForAccess,
    wanted = () => true,
  ): Promise<boolean> {
    if (await this.allowed(url, ask, wanted)) {
      return true;
    }
    if (!wanted()) {
      return false;
    }
    const choice = await this.injector
      .get(UIAlert)
      .showConfirmWithYesNoTranslation(
        'LOCAL_NETWORK_REFUSED_TEXT',
        'LOCAL_NETWORK_REFUSED_TITLE',
        'SCAN_OPEN_SETTINGS',
        'CANCEL',
        true,
      );
    if (choice !== 'YES') {
      return false;
    }
    await this.openSettings();
    return this.allowed(url, 'unasked', wanted);
  }

  /**
   * Opens the page of the app in the settings of the phone and resolves whether
   * that worked: on Android once the user is back and with a message if it did
   * not, on an iPhone at once.
   */
  public async openSettings(): Promise<boolean> {
    try {
      return await this.plugin.openSettings();
    } catch (error) {
      this.uiLog.error('Local network - settings did not open', error);
    }
    if (this.needed) {
      await this.injector
        .get(UIAlert)
        .showMessage(
          'DEVICES.OPEN_APP_SETTINGS_FAILED',
          undefined,
          undefined,
          true,
        );
    }
    return false;
  }

  private async askFor(
    host: string,
    ask: AskForAccess,
    wanted: () => boolean,
  ): Promise<boolean> {
    try {
      const { state, silent } = await this.plugin.access({ host });
      if (state === 'free') {
        return true;
      }
      // Bluetooth may have been allowed after a refusal: then a request is enough.
      if (!silent) {
        if (!wanted() || (state !== 'unasked' && ask === 'unasked')) {
          return false;
        }
        if (state !== 'denied') {
          await this.injector
            .get(UIAlert)
            .showMessage(
              'LOCAL_NETWORK_ASK_TEXT',
              'LOCAL_NETWORK_ASK_TITLE',
              'NEXT',
              true,
            );
        }
      }
      return (await this.plugin.requestAccess()).state === 'free';
    } catch (error) {
      // The request itself then shows whether the address can be reached.
      this.uiLog.error('Local network - access not known', error);
      return true;
    }
  }
}

/** Without brackets around an IPv6 address; '' for what is no address. */
function hostOf(url = ''): string {
  const address = url.trim();
  const full = /^[a-z]+:\/\//i.test(address) ? address : `http://${address}`;
  try {
    return new URL(full).hostname.replace(/^\[|\]$/g, '');
  } catch {
    return '';
  }
}
