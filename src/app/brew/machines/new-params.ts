import type { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { deviceParams } from '../../../stores/preparations/preparation-device-rules';
import type { MachineParams } from './machine-face';

/** The settings of a Gaggiuino are none of its connection, so they are not known there. */
type Known = Exclude<keyof MachineParams, PreparationDeviceType.GAGGIUINO>;

/** The settings of a machine that a brew has before anything is chosen there. */
export function newParams<K extends Known>(kind: K): MachineParams[K] {
  const params: unknown = deviceParams(kind);
  return params as MachineParams[K];
}
