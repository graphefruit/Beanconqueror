import { effect, inject, InjectionToken, Service } from '@angular/core';

import { Haptics, NotificationType } from '@capacitor/haptics';

import { SettingsStore } from '../../stores/settings/settings.store';

/** The part of Ionic's global config this service changes. */
export interface IonicHapticsConfig {
  set(key: 'haptics', value: boolean): void;
}

/** Ionic sets its config up while the app starts, so it is looked up late. */
export const IONIC_HAPTICS_CONFIG = new InjectionToken<
  () => IonicHapticsConfig | undefined
>('IONIC_HAPTICS_CONFIG', {
  providedIn: 'root',
  factory: () => () =>
    (window as Window & { Ionic?: { config?: IonicHapticsConfig } }).Ionic
      ?.config,
});

/**
 * Ionic's own haptics (toggle drag, reorder, date wheel on iOS) follow the
 * app's haptic setting. Ionic reads its config anew for every haptic, so a
 * changed setting takes effect at once; main.ts starts with them off so
 * nothing vibrates before the stored setting is read.
 */
@Service()
export class HapticService {
  public constructor() {
    const settings = inject(SettingsStore).settings;
    const ionicConfig = inject(IONIC_HAPTICS_CONFIG);
    effect(() => {
      ionicConfig()?.set('haptics', settings().haptic_feedback_active === true);
    });
  }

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
