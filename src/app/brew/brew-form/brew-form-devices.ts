import { computed, inject, Injectable } from '@angular/core';

import { Platform } from '@ionic/angular';

import { MACHINE_CAPABILITIES } from '../../../brew-session/rules/machine-capabilities';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import type {
  DeviceFacts,
  KnownMachine,
} from '../../../stores/brews/device-standing-rules';
import {
  DEVICE_ROLES,
  type DeviceWords,
} from '../../../stores/brews/device-text';
import { devicesOfBrew } from '../../../stores/brews/devices-of-brew-rules';
import { DeviceState } from '../../../stores/devices/device-state';
import { MACHINE_TYPE_KEYS } from '../../profile/devices/devices';
import { faceOf } from '../machines/machine-faces';
import { BrewEntryState } from './brew-entry-state';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormSources } from './brew-form-sources';
import { MACHINE_OF_BREW } from './form-machine';

/**
 * How the devices of the brew stand: what the session tells of them, and what is set up and
 * connected. Rows, places and warnings follow from `facts` by their rules.
 */
@Injectable()
export class BrewFormDevices {
  private readonly session = inject(BREW_SESSION);
  private readonly brew = inject(BrewEntryState);
  private readonly settings = inject(BrewFormSources).settings;
  private readonly connected = inject(DeviceState);
  private readonly atHand = inject(MACHINE_OF_BREW);
  private readonly hasBluetooth = inject(Platform).is('capacitor');
  private readonly text = appText();
  private readonly language = appLanguage();

  public readonly words = computed<DeviceWords>(() => ({
    t: this.text,
    language: this.language(),
  }));

  private readonly beside = computed(() => {
    const scale = this.connected.scale();
    const pressure = this.connected.pressureDevice();
    const thermometer = this.connected.temperatureDevice();
    const refractometer = this.connected.refractometerDevice();
    return devicesOfBrew(this.settings(), this.brew.style(), {
      scale: scale && {
        device_id: scale.device_id,
        device_name: scale.device_name,
        supportsTaring: scale.supportsTaring,
        battery: scale.battery(),
      },
      pressureSensor: pressure && {
        device_name: pressure.device_name,
        battery: pressure.battery(),
      },
      thermometer: thermometer && { device_name: thermometer.device_name },
      refractometer: refractometer && {
        device_name: refractometer.device_name,
      },
      search: this.connected.scaleSearch(),
    });
  });

  /** A browser has no Bluetooth: its session makes these three up, and they count as connected. */
  private readonly madeUp = computed<DeviceFacts['devices']>(() =>
    this.hasBluetooth
      ? {}
      : Object.fromEntries(
          (['scale', 'pressureSensor', 'thermometer'] as const).map(
            (device) => [
              device,
              { name: this.text(DEVICE_ROLES[device]), connected: true },
            ],
          ),
        ),
  );

  /** It was there, and sends nothing any more: its connection only says how the last search went. */
  private readonly isMachineSilent = computed(() => {
    const { machineMissing, away } = this.session.sources();
    return machineMissing || away.includes('machine');
  });

  private readonly machine = computed<KnownMachine | undefined>(() => {
    const connection = this.atHand.connection();
    const isOff = faceOf(connection?.type)?.tellsPower
      ? this.atHand.isOff?.()
      : undefined;
    return (
      connection && {
        type: connection.type,
        name: this.text(MACHINE_TYPE_KEYS[connection.type]),
        connected: this.atHand.isLookedFor?.()
          ? undefined
          : connection.connected && !this.isMachineSilent(),
        ...(isOff !== undefined && { isOff }),
      }
    );
  });

  public readonly facts = computed<DeviceFacts>(() => {
    const { devices, scaleSearch, otherScale } = this.beside();
    const machine = this.machine();
    return {
      state: this.session.state(),
      offers: this.session.offers(),
      sources: this.session.sources(),
      silent: this.session.silent(),
      stopsAt: this.session.stopsAt(),
      ...(machine && { machine }),
      devices: { ...this.madeUp(), ...devices },
      ...(scaleSearch && { scaleSearch }),
      ...(otherScale && { otherScale }),
      readsTds: this.brew.fields().includes('tds'),
    };
  });

  /** The machine sends nothing in a shot, its curve is taken over afterwards. */
  public readonly importsCurve = computed(
    () => MACHINE_CAPABILITIES[this.machine()?.type]?.importOnly === true,
  );

  /** The scale of the brew can be set to zero, also while it is away. */
  public readonly canTare = computed(() => this.beside().canTare);

  /** Those that hand over a value at a tap, whether they measure the brew or not. */
  public readonly inReach = computed(() => ({
    scale: this.connected.scaleConnected(),
    refractometer: this.connected.refractometerDevice() !== null,
  }));
}
