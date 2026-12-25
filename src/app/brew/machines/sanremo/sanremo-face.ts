import { MACHINE_CAPABILITIES } from '../../../../brew-session/rules/machine-capabilities';
import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import type { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ISanremoYOUParams } from '../../../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import { sanremoControls } from '../../../../stores/brews/sanremo-brew-rules';
import { positiveDecimal } from '../../../../stores/core/number-text';
import type { MachineFaces } from '../machine-face';
import { newParams } from '../new-params';

const { SANREMO_YOU } = PreparationDeviceType;
const { startedByApp } = MACHINE_CAPABILITIES[SANREMO_YOU];

export const SANREMO_FACE: MachineFaces[PreparationDeviceType.SANREMO_YOU] = {
  first: (taken) => taken ?? newParams(SANREMO_YOU),
  stop: (params) => ({
    now: startedByApp(params)
      ? { weight: positiveDecimal(params.stopAtWeight) }
      : undefined,
    write: ({ weight }) => ({ ...params, stopAtWeight: weight }),
  }),
};

/** Another program, or none: a brew that is only recorded keeps no weight to stop at. */
export function withSanremoMode(
  params: ISanremoYOUParams,
  selectedMode: SanremoYOUMode,
): ISanremoYOUParams {
  return {
    ...params,
    selectedMode,
    ...(!sanremoControls(selectedMode) && { stopAtWeight: 0 }),
  };
}
