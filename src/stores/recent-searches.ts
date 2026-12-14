import { signal } from '@angular/core';

import { recentSearchesOf, rememberSearch } from './recent-search-rules';

/**
 * The terms searched last in one list. Kept in the web storage of this
 * device only, outside the app database, so no backup, export or sync
 * carries them; where that storage fails the list searches without them.
 */
export class RecentSearches {
  private readonly key: string;
  private readonly kept = signal<readonly string[]>([]);
  /** Newest first. */
  public readonly terms = this.kept.asReadonly();

  public constructor(list: string) {
    this.key = `RECENT_SEARCH_${list}`;
    try {
      this.kept.set(recentSearchesOf(localStorage.getItem(this.key)));
    } catch {
      // Without stored terms the list starts without a history.
    }
  }

  public remember(term: string): void {
    const terms = rememberSearch(this.kept(), term);
    if (terms !== this.kept()) {
      this.keep(terms);
    }
  }

  public clear(): void {
    this.keep([]);
  }

  private keep(terms: readonly string[]): void {
    this.kept.set(terms);
    try {
      if (terms.length > 0) {
        localStorage.setItem(this.key, JSON.stringify(terms));
      } else {
        localStorage.removeItem(this.key);
      }
    } catch {
      // Kept for this visit of the list only.
    }
  }
}
