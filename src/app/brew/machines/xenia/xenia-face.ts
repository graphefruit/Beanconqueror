import {
  LAST_GENERAL_SCRIPT,
  type XeniaChoice,
} from '../../../../brew-session/machines/xenia';
import { MACHINE_CAPABILITIES } from '../../../../brew-session/rules/machine-capabilities';
import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import { positiveDecimal } from '../../../../stores/core/number-text';
import type { MachineFaces, MachineTold } from '../machine-face';
import { newParams } from '../new-params';

const { XENIA } = PreparationDeviceType;
const { startedByApp } = MACHINE_CAPABILITIES[XENIA];

/** The scripts that a brew chooses, each by its number; 0 for none. */
const SCRIPTS = [
  'scriptStartId',
  'scriptAtFirstDripId',
  'scriptAtWeightReachedId',
] as const satisfies readonly (keyof XeniaChoice)[];

export const XENIA_FACE: MachineFaces[PreparationDeviceType.XENIA] = {
  // Only the machine itself knows its scripts, so a brew has none of one that is away.
  first: (taken = newParams(XENIA), { connected, names }) =>
    connected ? withoutGone(taken, names) : undefined,
  stop: (params) => ({
    now: startedByApp(params)
      ? {
          weight: positiveDecimal(params.scriptAtWeightReachedNumber),
          brewByWeight: params.brew_by_weight_active === true,
        }
      : undefined,
    write: ({ weight, brewByWeight }) => ({
      ...params,
      scriptAtWeightReachedNumber: weight,
      ...(brewByWeight !== undefined && {
        brew_by_weight_active: brewByWeight,
      }),
    }),
  }),
};

/** Somebody can have deleted a script since the brew before; those of every Xenia stay. */
function withoutGone(
  params: XeniaChoice,
  names: MachineTold['names'],
): XeniaChoice {
  const gone = SCRIPTS.filter(
    (script) =>
      params[script] > LAST_GENERAL_SCRIPT &&
      names?.has(params[script]) === false,
  );
  return {
    ...params,
    ...Object.fromEntries(gone.map((script) => [script, 0])),
  };
}

/** The other scripts belong to the one for the start, so without that there are none. */
export function withStartScript(
  params: XeniaChoice,
  script: number,
): XeniaChoice {
  return {
    ...params,
    scriptStartId: script,
    ...(script === 0 && { scriptAtFirstDripId: 0, scriptAtWeightReachedId: 0 }),
  };
}
