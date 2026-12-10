import { effect, inject, InjectionToken, Service } from '@angular/core';

import { Haptics } from '@capacitor/haptics';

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
}
