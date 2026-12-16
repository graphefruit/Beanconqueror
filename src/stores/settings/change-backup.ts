import { inject, Service } from '@angular/core';

import { UIExportImportHelper } from '../../services/uiExportImportHelper';

/**
 * The backup before a change of many brews, on its own so the equipment
 * runners need not load all of `BackupCommands`.
 */
@Service()
export class ChangeBackup {
  private readonly uiExportImportHelper = inject(UIExportImportHelper);

  /**
   * Saves all data into a backup file before a change of many brews
   * (deleting with brews, merging, splitting); false when that failed, and
   * nothing may be changed.
   */
  public backupBeforeChange(): Promise<boolean> {
    return this.uiExportImportHelper.writeBackupBeforeChange();
  }
}
