import { TestBed } from '@angular/core/testing';

import { UIExportImportHelper } from '../../../services/uiExportImportHelper';
import { ChangeBackup } from '../change-backup';

describe('ChangeBackup', () => {
  it('tells whether the backup before a change was written', async () => {
    const writeBackupBeforeChange = jasmine
      .createSpy('writeBackupBeforeChange')
      .and.resolveTo(false);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: UIExportImportHelper,
          useValue: { writeBackupBeforeChange },
        },
      ],
    });

    expect(await TestBed.inject(ChangeBackup).backupBeforeChange()).toBeFalse();
    expect(writeBackupBeforeChange).toHaveBeenCalledTimes(1);
  });
});
