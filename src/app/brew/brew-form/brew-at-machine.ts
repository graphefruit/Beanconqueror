import { computed, inject, signal, type Signal } from '@angular/core';

import { appText } from '../../../services/i18n/app-language';
import type { BrewEntry } from '../../../stores/brews/brew-entry';
import { deviceLines } from '../../../stores/brews/device-line-rules';
import { MACHINE_TYPE_KEYS } from '../../profile/devices/devices';
import type { MachineFace, MachineFacts } from '../machines/machine-face';
import { faceOf } from '../machines/machine-faces';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormDevices } from './brew-form-devices';
import { BrewFormFacts } from './brew-form-facts';
import { MACHINE_OF_BREW, toldBy } from './form-machine';

/** What the row and the sheet of a machine go by. */
export interface BrewAtMachine {
  /**
   * What the brew has chosen, with the kind of machine that it is chosen at: a stored brew can
   * have been made at another one than its method has by now.
   */
  readonly chosen?: BrewEntry['machine'];
  /** Of that machine, or of the one that nothing is chosen at yet. */
  readonly name: string;
  /** What is special to it; undefined for no machine, and for one of a later version. */
  readonly face?: Partial<MachineFace<unknown>>;
  /** How it stands, in the words of the sheet of the devices; undefined while nobody looks for it. */
  readonly stands?: { readonly state: string; readonly warn: boolean };
  /** The name of the method. */
  readonly method: string;
  readonly facts: MachineFacts;
}

/** To be called in the injection context of the form. */
export function brewAtMachine(): Signal<BrewAtMachine> {
  const brew = inject(BrewEntryState);
  const form = inject(BrewFormFacts);
  const devices = inject(BrewFormDevices);
  const text = appText();
  const told = toldBy(
    signal(inject(MACHINE_OF_BREW)),
    computed(() => form.method()?.connectedPreparationDevice?.type),
  );
  return computed(() => {
    const { machine: chosen, stopFrom } = brew.entry();
    const { state, sources, fields } = form.now();
    const { machine } = devices.facts();
    const { names } = told();
    const type = chosen?.type ?? machine?.type;
    const face = faceOf(type);
    const stands = deviceLines(devices.facts(), devices.words()).find(
      ({ device }) => device === 'machine',
    );
    return {
      chosen,
      name: face ? text(MACHINE_TYPE_KEYS[type]) : '',
      face,
      // One that is not that of the brew says nothing of it.
      stands: type === machine?.type ? stands : undefined,
      method: form.method()?.name ?? '',
      facts: {
        connected: machine?.connected,
        names,
        phase: state.phase,
        isGone: brew.isChoiceGone(),
        isWeighed: sources.weight !== null,
        stopFrom,
        hasFirstDrip: fields.includes('coffee_first_drip_time'),
      },
    };
  });
}
