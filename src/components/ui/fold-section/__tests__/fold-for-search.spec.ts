import { signal } from '@angular/core';

import { foldForSearch } from '../fold-for-search';

describe('foldForSearch', () => {
  it('opens with each search and is as before once that is over', () => {
    const isSearching = signal(false);
    const { expanded, fold } = foldForSearch(isSearching);
    expect(expanded()).toBeFalse();

    isSearching.set(true);
    expect(expanded()).toBeTrue();
    fold(false);
    expect(expanded()).toBeFalse();

    isSearching.set(false);
    expect(expanded()).toBeFalse();
    fold(true);
    isSearching.set(true);
    expect(expanded()).withContext('a new search').toBeTrue();
    fold(false);
    isSearching.set(false);
    expect(expanded()).withContext('unfolded before the search').toBeTrue();
  });

  it('starts open where it is told to', () => {
    const startsOpen = signal(true);
    const { expanded, fold } = foldForSearch(signal(false), startsOpen);
    expect(expanded()).toBeTrue();

    fold(false);
    expect(expanded()).toBeFalse();
  });
});
