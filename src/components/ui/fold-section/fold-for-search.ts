import { computed, linkedSignal, type Signal } from '@angular/core';

/** Whether a fold section is open, and its key. */
export interface SearchedFold {
  readonly expanded: Signal<boolean>;
  readonly fold: (expanded: boolean) => void;
}

/**
 * The state of a fold section that a search looks into as well: each search opens it, so what is
 * found there shows, and once the search is over it is as it was before.
 */
export function foldForSearch(
  isSearching: Signal<boolean>,
  startsOpen: () => boolean = () => false,
): SearchedFold {
  const startsSo = computed(startsOpen);
  const atRest = linkedSignal(() => startsSo());
  const inSearch = linkedSignal({
    source: isSearching,
    computation: () => true,
  });
  return {
    expanded: computed(() => (isSearching() ? inSearch() : atRest())),
    fold: (expanded) =>
      isSearching() ? inSearch.set(expanded) : atRest.set(expanded),
  };
}
