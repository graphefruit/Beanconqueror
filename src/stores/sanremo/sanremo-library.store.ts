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
  public readonly builtins = computed(() =>
    (this.loaded() ?? []).filter((profile) => profile.group === 'builtin'),
  );

  public readonly builtinNames = computed(() =>
    this.builtins().map((profile) => profile.name),
  );

  /** Undefined also while the library loads. */
  public find(id: string): SanremoLibraryProfile | undefined {
    return this.loaded()?.find((profile) => profile.id === id);
  }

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
