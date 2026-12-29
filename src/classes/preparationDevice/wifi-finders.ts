import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { findMeticulous } from './meticulous/meticulous-discovery';
import { findSanremo } from './sanremo/sanremo-discovery';
import { WifiFinder } from './wifi-discovery';

/** The machines the app can search in the Wi-Fi; the address of the others is typed. */
export const WIFI_FINDERS: Readonly<
  Partial<Record<PreparationDeviceType, WifiFinder>>
> = {
  [PreparationDeviceType.SANREMO_YOU]: findSanremo,
  [PreparationDeviceType.METICULOUS]: findMeticulous,
};
