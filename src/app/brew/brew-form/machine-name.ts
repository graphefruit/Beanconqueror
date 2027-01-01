import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import type { AppText } from '../../../interfaces/i18n/appText';
import type { IPreparation } from '../../../interfaces/preparation/iPreparation';
import type { DeepReadonly } from '../../../stores/core/read-only';
import { MACHINE_TYPE_KEYS } from '../../profile/devices/devices';

/** The name of the machine that a method connects; '' for a method without one. */
export function machineNameOf(
  method:
    DeepReadonly<Pick<IPreparation, 'connectedPreparationDevice'>> | undefined,
  t: AppText,
): string {
  const type = method?.connectedPreparationDevice?.type;
  const key =
    type && type !== PreparationDeviceType.NONE
      ? MACHINE_TYPE_KEYS[type]
      : undefined;
  return key ? t(key) : '';
}
