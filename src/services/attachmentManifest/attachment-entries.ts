import { IAttachmentManifestEntry } from '../../interfaces/changeTracking/iAttachmentManifest';

/** The owner of a manifest entry: one stored entry of one collection. */
export function ownerOf(_collection: string, _uuid: string): string {
  return _collection + '\u0000' + _uuid;
}

/** The key of a manifest entry: one file of one owner. */
export function keyOf(
  _collection: string,
  _uuid: string,
  _path: string,
): string {
  return _collection + '\u0000' + _uuid + '\u0000' + _path;
}

/**
 * The entries of the attachment manifest by key, with the keys of each
 * owner, so one owner is dropped without a scan of all entries.
 */
export class AttachmentEntries {
  private readonly entries = new Map<string, IAttachmentManifestEntry>();
  private readonly keysByOwner = new Map<string, Set<string>>();

  public get size(): number {
    return this.entries.size;
  }

  public get(_key: string): IAttachmentManifestEntry | undefined {
    return this.entries.get(_key);
  }

  public keys(): IterableIterator<string> {
    return this.entries.keys();
  }

  public values(): IterableIterator<IAttachmentManifestEntry> {
    return this.entries.values();
  }

  public set(_key: string, _entry: IAttachmentManifestEntry): void {
    this.entries.set(_key, _entry);
    const owner = ownerOf(_entry.collection, _entry.owner_uuid);
    let keys = this.keysByOwner.get(owner);
    if (keys === undefined) {
      keys = new Set();
      this.keysByOwner.set(owner, keys);
    }
    keys.add(_key);
  }

  public delete(_key: string): void {
    const entry = this.entries.get(_key);
    if (entry === undefined) {
      return;
    }
    this.entries.delete(_key);
    const owner = ownerOf(entry.collection, entry.owner_uuid);
    const keys = this.keysByOwner.get(owner);
    keys?.delete(_key);
    if (keys?.size === 0) {
      this.keysByOwner.delete(owner);
    }
  }

  /** Drops all entries of the owner; true when it had any. */
  public removeOwner(_owner: string): boolean {
    const keys = this.keysByOwner.get(_owner);
    if (keys === undefined) {
      return false;
    }
    for (const key of keys) {
      this.entries.delete(key);
    }
    this.keysByOwner.delete(_owner);
    return true;
  }
}
