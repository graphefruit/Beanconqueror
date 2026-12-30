import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { findMeticulous } from './meticulous/meticulous-discovery';
import { findSanremo } from './sanremo/sanremo-discovery';
import { WifiFinder } from './wifi-discovery';
import { findXenia } from './xenia/xenia-discovery';

/** The machines the app can search in the Wi-Fi; the address of the others is typed. */
export const WIFI_FINDERS: Readonly<
  Partial<Record<PreparationDeviceType, WifiFinder>>
> = {
  [PreparationDeviceType.SANREMO_YOU]: findSanremo,
  [PreparationDeviceType.METICULOUS]: findMeticulous,
  [PreparationDeviceType.XENIA]: findXenia,
};

/**
 * The mDNS service type each machine announces. Addresses announcing it are
 * probed first, the whole network only if no machine is among them. iOS also needs each type listed under
 * NSBonjourServices in Info.plist.
 */
export const WIFI_SERVICES: Readonly<
  Partial<Record<PreparationDeviceType, string>>
> = {
  [PreparationDeviceType.XENIA]: '_http._tcp',
};
