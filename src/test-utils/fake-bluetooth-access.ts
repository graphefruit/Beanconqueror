import { Subject } from 'rxjs';

import { BluetoothOfPhone } from '../services/coffeeBluetoothDevices/search-problem';

/**
 * Bluetooth of a phone as far as the app may use it. A case says what is
 * allowed and what the user answers; what was asked is noted.
 */
export class FakeBluetoothAccess implements BluetoothOfPhone {
  public location = true;
  public nearby = true;
  public askable = true;
  public on = true;
  /** What the user does with a question, e.g. allow it or refuse it for good. */
  public answer: () => void = () => undefined;
  public readonly asked: ('location' | 'nearby')[] = [];

  public hasLocationPermission = () => Promise.resolve(this.location);
  public hasBluetoothPermission = () => Promise.resolve(this.nearby);
  public permissionAskable = () => Promise.resolve(this.askable);
  public isBleEnabled = () => Promise.resolve(this.on);
  public enableIOSBluetooth = () => Promise.resolve(this.on);

  public requestLocationPermissions = () => {
    this.asked.push('location');
    this.answer();
    return this.hasLocationPermission();
  };

  public requestBluetoothPermissions = () => {
    this.asked.push('nearby');
    this.answer();
    return this.hasBluetoothPermission();
  };
}

/** `Platform` of an Android phone or an iPhone; `resume` tells that the user is back. */
export function fakePlatform(name: 'android' | 'ios') {
  return {
    is: (asked: string) => asked === name,
    resume: new Subject<void>(),
    pause: new Subject<void>(),
  };
}
