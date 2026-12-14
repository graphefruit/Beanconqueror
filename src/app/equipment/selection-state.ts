import { linkedSignal } from '@angular/core';

interface Choosable {
  readonly config: { readonly uuid: string };
  readonly name: string;
}

/** What an equipment chooser hands back to the entity picker. */
export interface SelectResult {
  readonly selected_values: string[];
  readonly selected_text: string;
}

/**
 * The ticks and the chosen row of an equipment chooser, both following the
 * values it opened with until the user changes them.
 */
export function selectionState(
  selectedValues: () => readonly string[],
  startRow: () => string | undefined = () => selectedValues()[0],
) {
  const multipleSelection = linkedSignal<Record<string, boolean>>(() =>
    Object.fromEntries(selectedValues().map((uuid) => [uuid, true])),
  );
  return {
    /** The ticked entries by uuid, when several can be chosen. */
    multipleSelection,
    /** The chosen row, when one can be chosen. */
    radioSelection: linkedSignal<string | undefined>(startRow),
    tick: (uuid: string, ticked: boolean): void => {
      multipleSelection.update((selection) => ({
        ...selection,
        [uuid]: ticked,
      }));
    },
    /** The ticked entries in the order given, never in the order of the taps. */
    ticked: <T extends Choosable>(entries: readonly T[]): T[] => {
      const selection = multipleSelection();
      return entries.filter((entry) => selection[entry.config.uuid] === true);
    },
  };
}

/** The uuids of the chosen entries and their names for the form field. */
export function selectResult(chosen: readonly Choosable[]): SelectResult {
  return {
    selected_values: chosen.map((entry) => entry.config.uuid),
    selected_text: chosen.map((entry) => entry.name).join(', '),
  };
}
