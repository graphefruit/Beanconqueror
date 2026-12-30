import { IAttachmentManifestEntry } from '../../interfaces/changeTracking/iAttachmentManifest';
import { AttachmentEntries, keyOf, ownerOf } from './attachment-entries';

function entry(_uuid: string, _path: string): IAttachmentManifestEntry {
  return {
    path: _path,
    collection: 'BREWS',
    owner_uuid: _uuid,
    kind: 'photo',
    size: 1,
    mime: 'image/jpeg',
    checked_at: 1,
  };
}

function add(
  _entries: AttachmentEntries,
  _uuid: string,
  _path: string,
): string {
  const key = keyOf('BREWS', _uuid, _path);
  _entries.set(key, entry(_uuid, _path));
  return key;
}

describe('AttachmentEntries', () => {
  it('keeps owners and keys of different collections and uuids apart', () => {
    expect(ownerOf('BREWS', 'a')).not.toBe(ownerOf('BEANS', 'a'));
    expect(keyOf('BREWS', 'a', 'x.jpg')).not.toBe(keyOf('BREWS', 'ax', '.jpg'));
  });

  it('drops all entries of one owner and leaves the others', () => {
    const entries = new AttachmentEntries();
    add(entries, 'a', 'a1.jpg');
    add(entries, 'a', 'a2.jpg');
    const other = add(entries, 'b', 'b1.jpg');

    expect(entries.removeOwner(ownerOf('BREWS', 'a'))).toBeTrue();

    expect([...entries.keys()]).toEqual([other]);
    expect(entries.size).toBe(1);
    expect(entries.removeOwner(ownerOf('BREWS', 'a'))).toBeFalse();
  });

  it('forgets an owner once its last entry was deleted', () => {
    const entries = new AttachmentEntries();
    const first = add(entries, 'a', 'a1.jpg');
    const second = add(entries, 'a', 'a2.jpg');

    entries.delete(first);
    expect(entries.get(first)).toBeUndefined();
    expect([...entries.values()].map((_e) => _e.path)).toEqual(['a2.jpg']);

    entries.delete(second);
    entries.delete(second);
    expect(entries.size).toBe(0);
    expect(entries.removeOwner(ownerOf('BREWS', 'a'))).toBeFalse();
  });

  it('replaces an entry stored again under its key', () => {
    const entries = new AttachmentEntries();
    const key = add(entries, 'a', 'a1.jpg');
    entries.set(key, { ...entry('a', 'a1.jpg'), size: 5 });

    expect(entries.size).toBe(1);
    expect(entries.get(key)?.size).toBe(5);
    expect(entries.removeOwner(ownerOf('BREWS', 'a'))).toBeTrue();
    expect(entries.size).toBe(0);
  });
});
