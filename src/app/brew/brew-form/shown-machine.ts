import { computed, inject, type Signal } from '@angular/core';

import { appText } from '../../../services/i18n/app-language';
import type { BrewEntry } from '../../../stores/brews/brew-entry';
import { hasStoredShot } from '../../../stores/brews/brew-entry-rules';
import { deviceLines } from '../../../stores/brews/device-line-rules';
import { MACHINE_TYPE_KEYS } from '../../profile/devices/devices';
import type { MachineFace, MachineFacts } from '../machines/machine-face';
import { faceOf } from '../machines/machine-faces';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormDevices } from './brew-form-devices';
import { BrewFormFacts } from './brew-form-facts';

/** What the row and the sheet of a machine go by. */
export interface ShownMachine {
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
  readonly stands?: {
    readonly state: string;
    readonly warn: boolean;
    readonly isOn?: boolean;
  };
  readonly methodName: string;
  /** A stored brew as it was made: what it has chosen can be put right. */
  readonly isAsStored: boolean;
  readonly facts: MachineFacts;
}

/** Out of reach for a shot that is still to come, or runs: afterwards nothing depends on it. */
export function isAway({ stands, facts }: ShownMachine): boolean {
  return stands?.warn === true && facts.phase !== 'done';
}

/** To be called in the injection context of the form. */
export function shownMachine(): Signal<ShownMachine> {
  const brew = inject(BrewEntryState);
  const form = inject(BrewFormFacts);
  const devices = inject(BrewFormDevices);
  const text = appText();
  return computed(() => {
    const entry = brew.entry();
    const { machine: chosen, stopFrom } = entry;
    const { state, sources, fields } = form.now();
    const { machine } = devices.facts();
    const type = chosen?.type ?? machine?.type;
    const face = faceOf(type);
    // Another one than that of the brew says nothing of it.
    const isItsOwn = type === machine?.type;
    const stands = deviceLines(devices.facts(), devices.words()).find(
      ({ device }) => device === 'machine',
    );
    return {
      chosen,
      name: face ? text(MACHINE_TYPE_KEYS[type]) : '',
      face,
      stands: isItsOwn ? stands : undefined,
      methodName: form.method()?.name ?? '',
      isAsStored: hasStoredShot(entry),
      facts: {
        method: entry.draft.values.method_of_preparation,
        connected: isItsOwn ? machine?.connected : undefined,
        names: isItsOwn ? brew.told().names : undefined,
        phase: state.phase,
        isGone: brew.isChoiceGone(),
        isWeighed: sources.weight !== null,
        stopFrom,
        hasFirstDrip: fields.includes('coffee_first_drip_time'),
      },
    };
  });
}
