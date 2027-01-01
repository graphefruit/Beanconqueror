import { xor } from 'lodash';

import type { Measured } from '../../brew-session/brew-session';
import type { DraftValues } from './brew-draft';
import type { BrewEntry } from './brew-entry';
import type { AskedSources, HeldEntry } from './brew-entry-held';
import { askedFor } from './brew-entry-held-rules';
import { unseenFields } from './brew-entry-save-rules';
import { equipmentNames, type EquipmentSources } from './brew-equipment-rules';
import { stopAt } from './brew-target-rules';
import {
  momentWith,
  type BrewMoment,
  type ChangeFacts,
  type StopsOfChange,
} from './changed-value-rules';
import {
  bringsOtherStop,
  isStopOfPage,
  withStartStop,
} from './machine-choice-rules';

/**
 * What of a brew in its form the last choice is told from, as a pure function: how it stood before
 * and stands now, and the weight that it is stopped at.
 */

/** The weight that the choice would have brought in the place of a typed one. */
function insteadOfStop(
  held: HeldEntry,
  sources: AskedSources,
): StopsOfChange['instead'] {
  const { entry, opened } = held;
  const { change, values, brewed } = entry.draft;
  // That of a repeated brew stays with whatever is chosen, as long as it has that machine.
  const isRepeated =
    opened.stopFrom === 'form' && opened.machine.type === entry.machine?.type;
  if (brewed || isRepeated || !bringsOtherStop(change.before.values, values)) {
    return undefined;
  }
  const next = withStartStop(entry, askedFor(held, entry.draft, sources));
  const { stopFrom } = next;
  return next !== entry && isStopOfPage(stopFrom)
    ? { grams: stopAt(next, sources), from: stopFrom }
    : undefined;
}

/** Undefined where nothing was chosen, or where a brew was made with that by now. */
export function changeFacts(
  held: HeldEntry,
  measured: Measured,
  now: BrewMoment,
  sources: AskedSources & { readonly equipment: EquipmentSources },
): ChangeFacts | undefined {
  const { entry } = held;
  const { changed } = entry;
  if (!changed) {
    return undefined;
  }
  const { before, after, time = measured.time } = changed;
  const stopOf = (one: BrewEntry) => stopAt(one, sources);
  const instead = insteadOfStop(held, sources);
  const then = momentWith(before, { ...measured, time }, now, sources);
  return {
    before: then,
    now,
    comeOrGone: xor(
      unseenFields(entry, measured, now.facts.fields),
      unseenFields(before, measured, then.facts.fields),
    ),
    stops: {
      before: stopOf(before),
      after: stopOf(after),
      now: stopOf(entry),
      ...(instead && { instead }),
    },
    namesOf: (values: DraftValues) =>
      equipmentNames(values, entry.at, sources.equipment),
  };
}
