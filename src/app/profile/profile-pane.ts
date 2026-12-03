import { Injectable, signal } from '@angular/core';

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

/**
 * On a wide tablet, the page below a settings group that shows beside the hub
 * in place of the group. The profile page provides it; a row that leads to
 * such a page opens it here when it is inside that pane, and as a page of its
 * own on a phone, where no pane exists.
 */
@Injectable()
export class ProfilePane {
  public readonly target = signal<PaneTarget | undefined>(undefined);

  public open(page: PanePage, focus?: string): void {
    this.target.set({ page, focus });
  }

  public close(): void {
    this.target.set(undefined);
  }
}
