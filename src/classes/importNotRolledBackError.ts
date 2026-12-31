/**
 * An import failed and the values from before could not be written back
 * completely, so the stored data can be a mix of old and imported values.
 * `messageKey` is the text to show: it only names the backup written before
 * the import when there is one. `cause` is the error of the import.
 */
export class ImportNotRolledBackError extends Error {
  public readonly messageKey: string;

  constructor(_backupWritten: boolean, _cause?: unknown) {
    super('The import failed and could not be rolled back', {
      cause: _cause,
    });
    this.name = 'ImportNotRolledBackError';
    this.messageKey = _backupWritten
      ? 'IMPORT_NOT_ROLLED_BACK'
      : 'IMPORT_NOT_ROLLED_BACK_NO_BACKUP';
  }
}
