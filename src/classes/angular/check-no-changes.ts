import {
  EnvironmentProviders,
  provideCheckNoChangesConfig,
  provideZoneChangeDetection,
  provideZonelessChangeDetection,
} from '@angular/core';

export interface CheckNoChangesSwitch {
  readonly production: boolean;
  readonly CHECK_NO_CHANGES: {
    readonly enabled: boolean;
    readonly intervalMs: number;
  };
}

/**
 * Change detection of the app: zone.js, or, with the dev-only switch on,
 * zoneless plus an exhaustive checkNoChanges (NG0100 in the console).
 * Under zone.js every patched timer, promise and event runs a tick that
 * refreshes the Eager views first, so the check would stay silent for exactly
 * the plain fields zoneless misses; that is why the switch also drops zone.js
 * change detection. Never active in production.
 */
export function changeDetectionProviders(
  env: CheckNoChangesSwitch,
): EnvironmentProviders[] {
  if (env.production || !env.CHECK_NO_CHANGES.enabled) {
    return [provideZoneChangeDetection()];
  }
  const intervalMs = env.CHECK_NO_CHANGES.intervalMs;
  return [
    provideZonelessChangeDetection(),
    provideCheckNoChangesConfig(
      intervalMs > 0
        ? { exhaustive: true, interval: intervalMs }
        : { exhaustive: true },
    ),
  ];
}
