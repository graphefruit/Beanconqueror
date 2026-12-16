import { computed, Injectable, signal } from '@angular/core';

import { LOGS_PATH } from '../../stores/settings/settings-registry';
import { DEVICE_PAGES, DevicePage, DEVICES_PATH } from './devices/devices';

/** A page below a settings group that a wide tablet shows beside the hub. */
export type PanePage = DevicePage | 'logs';

export interface PaneTarget {
  readonly page: PanePage;
  /** Registry id of the control that takes focus once the page shows. */
  readonly focus?: string;
}

/** The pane page of a route path, or undefined for a path that leaves the hub. */
export function panePageOf(path: string): PanePage | undefined {
  if (path === LOGS_PATH) {
    return 'logs';
  }
  const page = path.startsWith(`${DEVICES_PATH}/`)
    ? path.slice(DEVICES_PATH.length + 1)
    : undefined;
  return DEVICE_PAGES.find((each) => each === page);
}

/** Marks a row that opens `PanePage`; going back puts focus on it again. */
export const PANE_PAGE_ATTRIBUTE = 'data-pane-page';

/**
 * On a wide tablet, the pages below a settings group that show beside the hub
 * in place of the group, a page opened from another page on top (Scale, then
 * its live graph). The profile page provides it; a row that leads to such a
 * page opens it here when it is inside that pane, and as a page of its own on
 * a phone, where no pane exists.
 */
@Injectable()
export class ProfilePane {
  private readonly pages = signal<readonly PaneTarget[]>([]);
  /** The page shown, or undefined for the group. */
  public readonly target = computed(() => this.pages().at(-1));

  /** Opens `page` on top of the page shown. */
  public open(page: PanePage, focus?: string): void {
    this.pages.update((pages) => [...pages, { page, focus }]);
  }

  /** Back one level; returns the page that was closed. */
  public back(): PanePage | undefined {
    const closed = this.target()?.page;
    this.pages.update((pages) => pages.slice(0, -1));
    return closed;
  }

  /** Back to the group. */
  public close(): void {
    this.pages.set([]);
  }
}
