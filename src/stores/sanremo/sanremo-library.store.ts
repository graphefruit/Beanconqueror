import { computed, inject, Service, signal } from '@angular/core';

import { UILog } from '../../services/uiLog';
import { loadSanremoLibrary, SanremoLibraryProfile } from './profile-library';

/**
 * The 56 shipped profiles, loaded with the first use, so the app start does
 * not carry them. Undefined until loaded.
 */
@Service()
export class SanremoLibraryStore {
  private readonly loaded = signal<
    readonly SanremoLibraryProfile[] | undefined
  >(undefined);

  public readonly profiles = this.loaded.asReadonly();

  /** The built-in profiles by slot 0–10, as the firmware holds them. */
  public readonly builtinNames = computed(() =>
    (this.loaded() ?? [])
      .filter((profile) => profile.group === 'builtin')
      .map((profile) => profile.name),
  );

  public constructor() {
    const uiLog = inject(UILog);
    loadSanremoLibrary().then(
      (profiles) => this.loaded.set(profiles),
      (error: unknown) =>
        uiLog.error(
          'Sanremo YOU - library not loaded',
          error instanceof Error ? error.message : typeof error,
        ),
    );
  }
}
