import { InjectionToken, linkedSignal, type Signal } from '@angular/core';

import type { MachineAtHand } from '../../../brew-session/brew-session';
import type { XeniaDevice } from '../../../classes/preparationDevice/xenia/xeniaDevice';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import type { MachineTold } from '../machines/machine-face';

/** The machine of the method, with the names of what it has. */
export interface MachineOfBrew extends MachineAtHand {
  readonly names?: Signal<MachineTold['names']>;
  /** It answers, but is switched off; false also of one that does not tell that. */
  readonly isOff?: Signal<boolean>;
  /** Also where it is looked for once more, and was in vain before. */
  readonly isLookedFor?: Signal<boolean>;
}

export const MACHINE_OF_BREW = new InjectionToken<MachineOfBrew>(
  'machine of the brew in a form',
);

/**
 * What the machine of a brew has told of itself, of the `type` that its method has. It stays
 * known while the machine is out of reach again, or a brew would lose what it has chosen there.
 */
export function toldBy(
  machine: Signal<MachineOfBrew | undefined>,
  type: Signal<PreparationDeviceType | undefined>,
): Signal<MachineTold> {
  const now = (): MachineTold => {
    const { connection, names } = machine() ?? {};
    const atHand = connection?.();
    // For a moment that of the method before is still at hand.
    const isItsOwn = atHand?.type === type();
    const named = isItsOwn ? names?.() : undefined;
    return {
      connected: isItsOwn ? atHand?.connected : undefined,
      ...(named && { names: named }),
    };
  };
  return linkedSignal<MachineTold, MachineTold>({
    source: now,
    computation: (told, before) =>
      told.connected === false && before?.value.connected ? before.value : told,
  });
}

/**
 * Reads what the machine at hand has noted down of a brew that was made at such a one, `madeAt`,
 * where its user wants that in the note. Only a Xenia notes anything.
 */
export function logReaderOf(
  machine: MachineAtHand | undefined,
  madeAt: PreparationDeviceType | undefined,
): (() => Promise<unknown>) | undefined {
  const { type, driver } = machine?.connection() ?? {};
  if ([type, madeAt].some((one) => one !== PreparationDeviceType.XENIA)) {
    return undefined;
  }
  const xenia = driver as XeniaDevice | undefined;
  return xenia?.getSaveLogfilesFromMachine()
    ? () => xenia.getLogs()
    : undefined;
}
