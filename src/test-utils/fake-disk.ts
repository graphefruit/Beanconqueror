/**
 * The files of the app in memory, for what reads and writes them through
 * `UIFileHelper`. A move does what the file plugin does on a device: it
 * deletes the file at the target first, so where the move then fails there is
 * none.
 */
export class FakeDisk {
  public readonly files = new Map<string, string>();
  /** Says which writes and moves fail, by the path written or moved to. */
  public refuses: (action: 'write' | 'move', path: string) => boolean = () =>
    false;

  public replaceInternalFileFromText(
    text: string,
    path: string,
  ): Promise<void> {
    if (this.refuses('write', path)) {
      return Promise.reject(new Error(`cannot write ${path}`));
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
    if (this.refuses('move', to)) {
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

  /** What it tells of a file does not matter, only that there is one. */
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
