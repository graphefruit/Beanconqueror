import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import {
  GAGGIMATE_FACE,
  GAGGIUINO_FACE,
} from './import-only/import-only-faces';
import type { MachineFace, MachineFaces } from './machine-face';
import { METICULOUS_FACE } from './meticulous/meticulous-face';
import { MOVE2_FACE } from './move2/move2-face';
import { SANREMO_FACE } from './sanremo/sanremo-face';
import { XENIA_FACE } from './xenia/xenia-face';

/** The only list of them. A machine that is missing here is none for the form. */
export const MACHINE_FACES: MachineFaces = {
  [PreparationDeviceType.SANREMO_YOU]: SANREMO_FACE,
  [PreparationDeviceType.METICULOUS]: METICULOUS_FACE,
  [PreparationDeviceType.XENIA]: XENIA_FACE,
  [PreparationDeviceType.MOVE2]: MOVE2_FACE,
  [PreparationDeviceType.GAGGIUINO]: GAGGIUINO_FACE,
  [PreparationDeviceType.GAGGIMATE]: GAGGIMATE_FACE,
};

/** Undefined without a machine, and for one of a later version, which is none for the form. */
export function faceOf(
  type: PreparationDeviceType | undefined,
): Partial<MachineFace<unknown>> | undefined {
  return MACHINE_FACES[type as keyof MachineFaces] as
    Partial<MachineFace<unknown>> | undefined;
}
