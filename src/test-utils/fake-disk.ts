/**
 * The files of the app in memory, for what reads and writes them through
 * `UIFileHelper`. A move does what the file plugin does on a device: it
 * deletes the file at the target first, so where the move then fails there is
 * none.
 */
export class FakeDisk {
  public readonly files = new Map<string, string>();
  /** Targets a file cannot be moved to. */
  public readonly failingMoves = new Set<string>();
  /** Nothing can be written any more, but files can be moved and deleted. */
  public full = false;

  public replaceInternalFileFromText(
    text: string,
    path: string,
  ): Promise<void> {
    if (this.full) {
      return Promise.reject(new Error('no space left'));
    }
    this.files.set(path, text);
    return Promise.resolve();
  }

  public renameInternalFile(from: string, to: string): Promise<void> {
    const text = this.files.get(from);
    if (text === undefined) {
      return Promise.reject(new Error(`no file ${from}`));
    }
    this.files.delete(to);
    if (this.failingMoves.has(to)) {
      return Promise.reject(new Error(`cannot move to ${to}`));
    }
    this.files.delete(from);
    this.files.set(to, text);
    return Promise.resolve();
  }

  public deleteInternalFile(path: string): Promise<void> {
    return this.files.delete(path)
      ? Promise.resolve()
      : Promise.reject(new Error(`no file ${path}`));
  }

  /** Any information says that the file is there. */
  public statInternalFile(path: string): Promise<object | undefined> {
    return Promise.resolve(this.files.has(path) ? {} : undefined);
  }

  public readInternalJSONFile(path: string): Promise<unknown> {
    const text = this.files.get(path);
    return text === undefined
      ? Promise.reject(new Error(`no file ${path}`))
      : Promise.resolve(JSON.parse(text));
  }
}
