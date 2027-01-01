import { inject, Service, signal } from '@angular/core';

import { Platform } from '@ionic/angular';

import { filter } from 'rxjs';

import {
  SearchBlocked,
  searchBlocked,
  SearchProblem,
} from '../stores/settings/search-blocked-rules';
import { CoffeeBluetoothDevicesService } from './coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import {
  bluetoothOn,
  searchProblem,
} from './coffeeBluetoothDevices/search-problem';
import { LocalNetworkAccess } from './local-network-access.service';
import { UIAlert } from './uiAlert';
import { UILog } from './uiLog';

/**
 * What keeps the Bluetooth search from running, and the ways around it: the
 * question of Android and the settings of the app. Asks only in `ask()`, for
 * which the user has pressed something.
 */
@Service()
export class SearchAccess {
  private readonly bluetooth = inject(CoffeeBluetoothDevicesService);
  private readonly network = inject(LocalNetworkAccess);
  private readonly platform = inject(Platform);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);

  /** A question of Android puts the app into the background as well. */
  private asking = false;
  private readonly settingsOpen = signal(true);
  /** False once an iPhone did not open them: the way is no longer offered. */
  public readonly settingsReachable = this.settingsOpen.asReadonly();

  /**
   * The user is back in the app, where he may have allowed what was missing.
   * Whoever searches on hears of it only here: on Android `openSettings()`
   * ends at the same moment.
   */
  public readonly returned = this.platform.resume.pipe(
    filter(() => !this.asking),
  );

  /** What keeps the search from running now, without asking the user. */
  public async read(): Promise<SearchProblem | undefined> {
    try {
      return await searchProblem(this.bluetooth);
    } catch (error) {
      this.uiLog.error('Bluetooth - access not known', error);
      return { reason: 'bluetooth-off' };
    }
  }

  /** As read(), after asking for what is missing and can still be asked for. */
  public async ask(): Promise<SearchProblem | undefined> {
    this.asking = true;
    try {
      const problem = await this.read();
      if (!problem || this.told(problem).action !== 'ask') {
        return problem;
      }
      const location =
        (await this.bluetooth.hasLocationPermission()) ||
        (await this.explained('BLUETOOTH_REQUEST_PERMISSION.LOCATION', () =>
          this.bluetooth.requestLocationPermissions(),
        ));
      const nearby =
        (await this.bluetooth.hasBluetoothPermission()) ||
        (await this.explained('BLUETOOTH_REQUEST_PERMISSION.BLUETOOTH', () =>
          this.bluetooth.requestBluetoothPermissions(),
        ));
      if (!location || !nearby) {
        // It may have been the last question that Android shows.
        return await this.read();
      }
      return (await bluetoothOn(this.bluetooth))
        ? undefined
        : { reason: 'bluetooth-off' };
    } catch (error) {
      this.uiLog.error('Bluetooth - could not ask for access', error);
      return { reason: 'bluetooth-off' };
    } finally {
      this.asking = false;
    }
  }

  /** The problem in the words of the phone, with what helps. */
  public told({ reason, askable }: SearchProblem): SearchBlocked {
    return searchBlocked(
      reason,
      this.platform.is('ios') ? 'ios' : 'android',
      askable,
    );
  }

  /** Whether the settings opened; `returned` tells when the user is back. */
  public async openSettings(): Promise<boolean> {
    const opened = await this.network.openSettings();
    if (!opened && this.platform.is('ios')) {
      this.settingsOpen.set(false);
    }
    return opened;
  }

  private async explained(
    text: string,
    request: () => Promise<boolean>,
  ): Promise<boolean> {
    await this.uiAlert.showMessage(text, undefined, undefined, true);
    return request();
  }
}
