import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ISanremoYOUParams } from '../../../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import type { DeviceWords } from '../../../../stores/brews/device-text';
import { sanremoProgramKey } from '../../../../stores/brews/sanremo-brew-rules';
import {
  brewStopProgram,
  type StopProgram,
} from '../../../../stores/preparations/stop-weight-rules';
import type { MachineFacts } from '../machine-face';

type Program = Pick<ISanremoYOUParams, 'selectedMode' | 'slot'>;

/** P1 to P3 or manual; none for a place, which runs a profile, and for one that is recorded. */
export function programOf(mode: SanremoYOUMode): StopProgram | undefined {
  return brewStopProgram(PreparationDeviceType.SANREMO_YOU, mode);
}

/** "P1", "Manual", "Place 12"; "Place" as long as none is chosen. */
export function programText(
  { selectedMode, slot }: Program,
  { t }: Pick<DeviceWords, 't'>,
): string {
  return selectedMode === SanremoYOUMode.SLOT_CONTROLLING && slot
    ? t('SANREMO_BREW.PLACE', { place: slot })
    : t(sanremoProgramKey(selectedMode));
}

/** The same with what is on a place, as far as the app knows that: "Place 12 · Gentle & Sweet". */
export function programInFull(
  params: Program,
  { names }: Pick<MachineFacts, 'names'>,
  words: Pick<DeviceWords, 't'>,
): string {
  const name =
    params.selectedMode === SanremoYOUMode.SLOT_CONTROLLING
      ? names?.get(params.slot)
      : undefined;
  return name
    ? words.t('SANREMO_BREW.PLACE_NAMED', { place: params.slot, name })
    : programText(params, words);
}

/** What a shot does that nothing stops at a weight. */
export function unstoppedText(
  mode: SanremoYOUMode,
  { t }: Pick<DeviceWords, 't'>,
): string {
  if (mode === SanremoYOUMode.MANUAL_CONTROLLING) {
    return t('BREW_MACHINE.YOU_STOP');
  }
  return programOf(mode)
    ? t('BREW_MACHINE.PROGRAM_RUNS')
    : t('BREW_MACHINE.PROFILE_RUNS');
}
