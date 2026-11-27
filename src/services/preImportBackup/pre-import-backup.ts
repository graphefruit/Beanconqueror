/**
 * Backups of the current data written before an import, in the app data
 * directory. Names and folder are the ones of version 9.0, so that it lists
 * and rotates the files written here, and lists its own here.
 */
export const PRE_IMPORT_BACKUP_FOLDER = 'pre-import';

const BACKUP_FILE_PATTERN =
  /^Beanconqueror_pre_(import|migration)_.*\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}-\d{3}Z(_imported)?\.zip$/;

const KEYS_WITH_DATA = [
  'SETTINGS',
  'BEANS',
  'BREWS',
  'MILL',
  'PREPARATION',
  'WATER',
  'GREEN_BEANS',
  'ROASTING_MACHINES',
  'GRAPH',
  'BARISTAMODE_BREWS',
];

/** The current data could not be saved, so nothing was imported. */
export class PreImportBackupError extends Error {}

/** For example pre-import/Beanconqueror_pre_import_2026-11-27_09-05-01-042Z.zip */
export function preImportBackupPath(_now: Date): string {
  const time = _now.toISOString().replace('T', '_').replace(/[:.]/g, '-');
  return `${PRE_IMPORT_BACKUP_FOLDER}/Beanconqueror_pre_import_${time}.zip`;
}

/** Backups before an import or before the data update to 9.0. */
export function isPreImportBackupFile(_name: string): boolean {
  return BACKUP_FILE_PATTERN.test(_name);
}

/** An empty file would push a real backup out of those 9.0 keeps. */
export function holdsDataToSave(_stored: any): boolean {
  return KEYS_WITH_DATA.some(
    (_key) => Array.isArray(_stored?.[_key]) && _stored[_key].length > 0,
  );
}
