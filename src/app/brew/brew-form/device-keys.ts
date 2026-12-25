import { Injectable } from '@angular/core';

import type { ToldAs } from './told';

/** The keys of the devices in a brew: try again, the other scale, connect and let go. */
@Injectable()
export class DeviceKeys {
  public press(_told: ToldAs<'device'>): void {
    // None of them does anything yet.
  }
}
