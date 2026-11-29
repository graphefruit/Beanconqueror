import {
  EnvironmentProviders,
  provideCheckNoChangesConfig,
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
 * Zoneless change detection, plus in development builds with the switch on an
 * exhaustive checkNoChanges: a value that changes without a signal or
 * markForCheck shows up as NG0100 in the console instead of a stale view.
 * Never active in production.
 */
export function changeDetectionProviders(
  env: CheckNoChangesSwitch,
): EnvironmentProviders[] {
  const zoneless = provideZonelessChangeDetection();
  if (env.production || !env.CHECK_NO_CHANGES.enabled) {
    return [zoneless];
  }
  const intervalMs = env.CHECK_NO_CHANGES.intervalMs;
  return [
    zoneless,
    provideCheckNoChangesConfig(
      intervalMs > 0
        ? { exhaustive: true, interval: intervalMs }
        : { exhaustive: true },
    ),
  ];
}
