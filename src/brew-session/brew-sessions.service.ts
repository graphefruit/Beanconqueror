import { DestroyRef, effect, inject, Service, untracked } from '@angular/core';

import { Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { filter, map } from 'rxjs';

import { triggerBrewByWeightWebhook } from '../classes/settings/brewByWeightWebhook';
import {
  CoffeeBluetoothDevicesService,
  CoffeeBluetoothServiceEvent,
} from '../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { ScaleSwitch } from '../services/scale-switch.service';
import { UILog } from '../services/uiLog';
import { UINotice } from '../services/uiNotice.service';
import { BrewRecordings } from '../stores/brews/brew-recordings';
import { DeviceState } from '../stores/devices/device-state';
import { brewScaleStyle } from '../stores/settings/scale-role-rules';
import { SettingsStore } from '../stores/settings/settings.store';
import type { AppOfBrew, DeviceChange } from './brew-parts';
import { BrewRun } from './brew-run';
import type { BrewSession, BrewSessionOptions } from './brew-session';
import type { FormerFormOptions, FormerFormSession } from './former-form';
import { isLookedFor } from './rules/machine-capabilities';

/** What each event says of a device that a brew uses. */
const DEVICE_CHANGES: Partial<
  Record<CoffeeBluetoothServiceEvent, DeviceChange>
> = {
  [CoffeeBluetoothServiceEvent.CONNECTED_SCALE]: {
    device: 'scale',
    came: true,
  },
  [CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE]: {
    device: 'scale',
    came: false,
  },
  [CoffeeBluetoothServiceEvent.CONNECTED_PRESSURE]: {
    device: 'pressure',
    came: true,
  },
  [CoffeeBluetoothServiceEvent.DISCONNECTED_PRESSURE]: {
    device: 'pressure',
    came: false,
  },
  [CoffeeBluetoothServiceEvent.CONNECTED_TEMPERATURE]: {
    device: 'temperature',
    came: true,
  },
  [CoffeeBluetoothServiceEvent.DISCONNECTED_TEMPERATURE]: {
    device: 'temperature',
    came: false,
  },
};

/**
 * Opens a session for a screen: `inject(BrewSessions).open({ … })` as a field, so in an
 * injection context. The devices get ready by themselves as soon as the first search for the machine
 * is over, and the session ends with the screen.
 */
@Service()
export class BrewSessions {
  public open(options: BrewSessionOptions): BrewSession {
    const run = runBrew(options, () => run.leave());
    let isOpen = false;
    effect(() => {
      if (!isOpen && !isLookedFor(options.machine?.connection())) {
        isOpen = true;
        untracked(() => void run.open());
      }
    });
    return run;
  }
}

/** The same for the old form, which says by itself when it opens and closes, see FormerFormSession. */
export function openForFormerForm(
  options: FormerFormOptions,
): FormerFormSession {
  return runBrew(options);
}

/** @param leaves what comes before the end, with which nobody can tell a device anything any more */
function runBrew(
  options: BrewSessionOptions & Partial<FormerFormOptions>,
  leaves?: () => void,
): BrewRun {
  const run = new BrewRun(options, appOfBrew());
  effect(() => run.followSources());
  followMethodWithScale(options, () => run.parts.scaleLink.isHeld());
  inject(DestroyRef).onDestroy(() => {
    leaves?.();
    run.dispose();
  });
  return run;
}

/**
 * With two scales the one of the method connects, on opening and on every change of the method;
 * within a recording only after its reset.
 */
function followMethodWithScale(
  {
    mode,
    plan,
    scaleStyle = () => plan().style,
  }: BrewSessionOptions & Partial<FormerFormOptions>,
  isRecorded: () => boolean,
): void {
  const scaleSwitch = inject(ScaleSwitch);
  let isFirst = true;
  effect(() => {
    const style = brewScaleStyle(scaleStyle(), {
      baristamode: mode.shots === 'series',
      isEdit: mode.stored,
      recording: isRecorded(),
    });
    if (style !== undefined) {
      untracked(() => scaleSwitch.follow(style, isFirst));
      isFirst = false;
    }
  });
}

function appOfBrew(): AppOfBrew {
  const bluetooth = inject(CoffeeBluetoothDevicesService);
  const translate = inject(TranslateService);
  const uiLog = inject(UILog);
  const notices = inject(UINotice);
  const recordings = inject(BrewRecordings);
  const { settings } = inject(SettingsStore);
  /** Stands for this brew among those that are recorded. */
  const brew = {};
  return {
    devices: inject(DeviceState),
    deviceChanges$: bluetooth.attachOnEvent().pipe(
      map((event) => DEVICE_CHANGES[event]),
      filter((change) => change !== undefined),
    ),
    awaitedScale: () => bluetooth.scaleTarget(),
    hasBluetooth: inject(Platform).is('capacitor'),
    settings,
    callWebhook: () =>
      triggerBrewByWeightWebhook(settings().brew_by_weight_webhook, uiLog),
    noteRecording: (runs) => recordings.note(brew, runs),
    words: {
      nameOfGeneral: (script) =>
        translate.instant(
          'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_LIST_GENERAL_' + script,
        ) as string,
      failed: () =>
        translate.instant('PREPARATION_DEVICE.NOTED_AS_FAILED') as string,
    },
    noticeAfterEnd: (key, tone) => notices.show(key, tone),
    log: (line) => uiLog.log(line),
    logError: (line, ...error) => uiLog.error(line, ...error),
  };
}
