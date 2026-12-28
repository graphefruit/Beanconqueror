import { DestroyRef, effect, inject } from '@angular/core';

import { Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { triggerBrewByWeightWebhook } from '../classes/settings/brewByWeightWebhook';
import { CoffeeBluetoothDevicesService } from '../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UILog } from '../services/uiLog';
import { DeviceState } from '../stores/devices/device-state';
import { SettingsStore } from '../stores/settings/settings.store';
import type { AppOfBrew } from './brew-parts';
import { BrewRun } from './brew-run';
import type { BrewSession, BrewSessionOptions } from './brew-session';
import type { FormerFormOptions, FormerFormSession } from './former-form';

/**
 * Opens a session for a screen: `inject(BrewSessions).open({ … })` as a field, so in an
 * injection context. The session ends with the screen.
 */
export abstract class BrewSessions {
  public abstract open(options: BrewSessionOptions): BrewSession;
}

/** The same for the old form, which still does a part of it by itself, see FormerFormSession. */
export function openForFormerForm(
  options: FormerFormOptions,
): FormerFormSession {
  const run = new BrewRun(options, appOfBrew());
  effect(() => run.followSources());
  inject(DestroyRef).onDestroy(() => run.dispose());
  return run;
}

function appOfBrew(): AppOfBrew {
  const bluetooth = inject(CoffeeBluetoothDevicesService);
  const translate = inject(TranslateService);
  const uiLog = inject(UILog);
  const { settings } = inject(SettingsStore);
  return {
    devices: inject(DeviceState),
    awaitedScale: () => bluetooth.scaleTarget(),
    hasBluetooth: inject(Platform).is('capacitor'),
    settings,
    callWebhook: () =>
      triggerBrewByWeightWebhook(settings().brew_by_weight_webhook, uiLog),
    words: {
      nameOfGeneral: (script) =>
        translate.instant(
          'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_LIST_GENERAL_' + script,
        ) as string,
      failed: () =>
        translate.instant('PREPARATION_DEVICE.NOTED_AS_FAILED') as string,
    },
    log: (line) => uiLog.log(line),
    logError: (line, ...error) => uiLog.error(line, ...error),
  };
}
