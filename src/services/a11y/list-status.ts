import { DestroyRef, effect, inject, untracked } from '@angular/core';

import { appText } from '../i18n/app-language';
import { Announcer } from './announcer.service';

/** The count of a narrowed list is said once typing pauses. */
export const STATUS_PAUSE_MS = 600;

/** How many entries a list shows, as it says them. */
export interface ListStatusView {
  /** A filter or the search narrows the list. */
  readonly narrowed: boolean;
  /** "4 of 312 beans": said while the list is narrowed. */
  readonly status: string;
  /** "312 beans": what shows once nothing narrows it any more. */
  readonly count: string;
}

/**
 * What a list says once it has settled: its status while narrowed, nothing
 * otherwise. After a filter was removed every list says the same, "Filter
 * Archive removed, 3 beans", with "n of m" only while a filter still
 * narrows it, as the count line under the chips then shows.
 */
export function listStatusSaid(
  view: ListStatusView,
  removed: string | undefined,
  text: (key: string, params: Record<string, string>) => string,
): string {
  const count = view.narrowed ? view.status : view.count;
  if (removed !== undefined) {
    return text('LIST_FILTER_REMOVED', { name: removed, count });
  }
  return view.narrowed ? view.status : '';
}

/** The announcer of a list; see `listStatusAnnouncer`. */
export interface ListStatusAnnouncer {
  /** The chip `name` was removed: the next status names it. */
  removed(name: string): void;
}

/**
 * Says the status of a list (`listStatusSaid`) once it stops changing for
 * a moment, under `key`, so a newer count replaces one still waiting. Call
 * in an injection context; it ends with it.
 */
export function listStatusAnnouncer(
  key: string,
  view: () => ListStatusView,
): ListStatusAnnouncer {
  const announcer = inject(Announcer);
  const text = appText();
  let removed: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const said = listStatusSaid(untracked(view), removed, text);
      removed = undefined;
      if (said) {
        announcer.announce(said, 'polite', key);
      }
    }, STATUS_PAUSE_MS);
  };
  effect(() => {
    view();
    untracked(schedule);
  });
  inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  return {
    removed: (name) => {
      removed = name;
      schedule();
    },
  };
}
