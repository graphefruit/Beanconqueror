import { inject, Service } from '@angular/core';

import {
  applyPatch,
  repairImportedSettings,
  SettingsPatch,
} from './settings-rules';
import { SettingsStore } from './settings.store';

/**
 * The writes of the settings page. Each resolves whether it was saved; when
 * not, the settings are as they were. Asking, messages and the services a
 * setting switches stay with the caller.
 */
@Service()
export class SettingsCommands {
  private readonly settings = inject(SettingsStore);

  /** Stores the fields of `patch` and what follows from them (`applyPatch`). */
  public change(patch: SettingsPatch): Promise<boolean> {
    return this.settings.update((draft) => applyPatch(draft, patch));
  }

  /** After an import, see `repairImportedSettings`. */
  public repairAfterImport(): Promise<boolean> {
    return this.settings.update(repairImportedSettings);
  }
}
