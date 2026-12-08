import { Service } from '@angular/core';

import { Haptics, NotificationType } from '@capacitor/haptics';

@Service()
export class HapticService {
  constructor() {}

  public vibrate(): Promise<void> {
    return Haptics.vibrate({ duration: 1000 });
  }

  /** A short tick, e.g. per step of a dial; nothing where it is not supported. */
  public async tick(): Promise<void> {
    try {
      // Without a started selection the plugin's selectionChanged() does nothing on any platform.
      await Haptics.selectionStart();
      await Haptics.selectionChanged();
    } catch {
      // A device without haptics just stays still.
    }
  }

  /** The feel of a success, e.g. a code recognised; nothing where it is not supported. */
  public async success(): Promise<void> {
    try {
      await Haptics.notification({ type: NotificationType.Success });
    } catch {
      // A device without haptics just stays still.
    }
  }
}
