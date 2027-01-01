import { MACHINE_CAPABILITIES } from '../../../../brew-session/rules/machine-capabilities';
import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import type { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ISanremoYOUParams } from '../../../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import type { DeviceWords } from '../../../../stores/brews/device-text';
import {
  sanremoControls,
  sanremoStartLabel,
} from '../../../../stores/brews/sanremo-brew-rules';
import { positiveDecimal } from '../../../../stores/core/number-text';
import type {
  ChosenLine,
  MachineFaces,
  MachineFacts,
  MachinePart,
} from '../machine-face';
import { newParams } from '../new-params';
import { stopLine, stopPart } from '../stop-words';
import { programInFull, programText, unstoppedText } from './sanremo-words';

const { SANREMO_YOU } = PreparationDeviceType;
const { startedByApp } = MACHINE_CAPABILITIES[SANREMO_YOU];

/** Grams, as they are typed or stored; 0 for none. */
function weightOf({ stopAtWeight }: ISanremoYOUParams): number {
  return positiveDecimal(stopAtWeight);
}

export const SANREMO_FACE: MachineFaces[PreparationDeviceType.SANREMO_YOU] = {
  first: (taken) => taken ?? newParams(SANREMO_YOU),
  // Its module in the network stays on.
  tellsPower: true,
  stop: (params) => ({
    now: startedByApp(params) ? { weight: weightOf(params) } : undefined,
    write: ({ weight }) => ({ ...params, stopAtWeight: weight }),
  }),
  line: lineOf,
  program: (params, _at, words) =>
    startedByApp(params) ? programText(params, words) : undefined,
  startWord: ({ selectedMode, slot }, { names }) =>
    sanremoStartLabel(selectedMode, slot, names?.get(slot)),
  parts: partsOf,
  sheet: async () =>
    (await import('./sanremo-sheet.component')).SanremoSheetComponent,
};

function lineOf(
  params: ISanremoYOUParams,
  at: MachineFacts,
  words: DeviceWords,
): ChosenLine {
  const { t } = words;
  return startedByApp(params)
    ? {
        title: `${t('SANREMO_BREW.MODE_CONTROL')} · ${programInFull(params, at, words)}`,
        below: stopLine(
          weightOf(params),
          at,
          unstoppedText(params.selectedMode, words),
          words,
        ),
      }
    : {
        title: t('SANREMO_BREW.MODE_RECORD'),
        below: t('BREW_MACHINE.AT_MACHINE'),
      };
}

function partsOf(
  params: ISanremoYOUParams,
  at: MachineFacts,
  words: DeviceWords,
): readonly MachinePart[] {
  const { t } = words;
  const name = t('SANREMO_BREW.MODE');
  if (!startedByApp(params)) {
    return [
      { name, value: t('SANREMO_BREW.MODE_RECORD') },
      {
        name: t('BREW_MACHINE.START_AND_STOP'),
        value: t('BREW_MACHINE.BY_MACHINE'),
      },
    ];
  }
  const program = programInFull(params, at, words);
  return [
    { name, value: t('SANREMO_BREW.MODE_CONTROL') },
    {
      name: t('SANREMO_BREW.PROGRAM'),
      value:
        at.phase === 'running' ? t('BREW_MACHINE.RUNS', { program }) : program,
    },
    stopPart(weightOf(params), at, words),
  ];
}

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
