import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import type { MachineFaces } from '../machine-face';
import { newParams } from '../new-params';

/**
 * Nothing is chosen at a machine whose shots are only imported: what a brew stores of it
 * tells which shot it has.
 */

export const GAGGIUINO_FACE: MachineFaces[PreparationDeviceType.GAGGIUINO] = {
  first: (taken) =>
    taken ?? { chosenProfileId: 0, chosenProfileName: '', shotId: 0 },
};

export const GAGGIMATE_FACE: MachineFaces[PreparationDeviceType.GAGGIMATE] = {
  first: (taken) => taken ?? newParams(PreparationDeviceType.GAGGIMATE),
};
