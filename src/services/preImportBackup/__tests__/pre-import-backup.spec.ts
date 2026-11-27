import {
  holdsDataToSave,
  isPreImportBackupFile,
  preImportBackupPath,
} from '../pre-import-backup';

describe('pre-import backup files', () => {
  it('names the file in UTC like version 9.0', () => {
    expect(
      preImportBackupPath(new Date(Date.UTC(2026, 10, 7, 9, 5, 1, 42))),
    ).toBe('pre-import/Beanconqueror_pre_import_2026-11-07_09-05-01-042Z.zip');
  });

  it('takes the backups before an import and before the data update', () => {
    const written = preImportBackupPath(new Date()).split('/')[1];
    expect(isPreImportBackupFile(written)).toBeTrue();
    expect(
      isPreImportBackupFile(
        'Beanconqueror_pre_import_2026-11-07_09-05-01-042Z_imported.zip',
      ),
    ).toBeTrue();
    expect(
      isPreImportBackupFile(
        'Beanconqueror_pre_migration_UPDATE_16_2026-11-07_09-05-01-042Z.zip',
      ),
    ).toBeTrue();
  });

  it('leaves out unfinished and other files', () => {
    expect(
      isPreImportBackupFile(
        'Beanconqueror_pre_import_2026-11-07_09-05-01-042Z.zip.part',
      ),
    ).toBeFalse();
    expect(isPreImportBackupFile('Beanconqueror.zip')).toBeFalse();
    expect(
      isPreImportBackupFile('Beanconqueror_automatic_export_07_11_2026.zip'),
    ).toBeFalse();
  });

  it('saves only when there are settings or entries', () => {
    expect(holdsDataToSave({ VERSION: [{}] })).toBeFalse();
    expect(holdsDataToSave(undefined)).toBeFalse();
    expect(holdsDataToSave({ SETTINGS: [{}] })).toBeTrue();
    expect(holdsDataToSave({ BREWS: [{}] })).toBeTrue();
  });
});
