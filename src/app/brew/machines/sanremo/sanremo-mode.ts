import type { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ISanremoYOUParams } from '../../../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import { sanremoControls } from '../../../../stores/brews/sanremo-brew-rules';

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
