import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import type { MachineFaces } from '../machine-face';
import { newParams } from '../new-params';

const { METICULOUS } = PreparationDeviceType;

/** It ends each shot itself, by its profile. */
export const METICULOUS_FACE: MachineFaces[PreparationDeviceType.METICULOUS] = {
  first: (taken = newParams(METICULOUS), { names }) =>
    names && !names.has(taken.chosenProfileId)
      ? { ...taken, chosenProfileId: '' }
      : taken,
};
