import { IAccessory } from '../../../interfaces/accessory/iAccessory';
import { Accessory } from '../accessory';

describe('Accessory', () => {
  const read = (stored: object) => {
    const accessory = new Accessory();
    accessory.initializeByObject(stored as IAccessory);
    return accessory;
  };

  it('starts empty, for every preparation and not archived', () => {
    const { config: _config, ...fields } = new Accessory();

    expect(fields).toEqual({
      name: '',
      kind: 'general',
      note: '',
      attachments: [],
      finished: false,
      tool_uuids: [],
    });
  });

  it('fills in what a stored entry lacks and reads a number as text', () => {
    const accessory = read({ name: 18, note: null, kind: null });

    expect(accessory.name).toBe('18');
    expect(accessory.note).toBe('');
    expect(accessory.kind).toBe('general');
    expect(accessory.finished).toBeFalse();
  });

  it('keeps a kind this version does not know, so saving the entry does not overwrite it', () => {
    expect(read({ kind: 'cold-brew' }).kind as string).toBe('cold-brew');
  });

  it('keeps only the texts of its lists', () => {
    const lists = read({
      attachments: ['basket.jpg', null, 5],
      tool_uuids: [null, 'tool-1'],
    });
    expect(lists.attachments).toEqual(['basket.jpg']);
    expect(lists.tool_uuids).toEqual(['tool-1']);

    for (const noList of [null, undefined, 'basket.jpg', 7]) {
      const accessory = read({ attachments: noList, tool_uuids: noList });
      expect(accessory.attachments).withContext(String(noList)).toEqual([]);
      expect(accessory.tool_uuids).withContext(String(noList)).toEqual([]);
    }
  });

  it('leaves the stored entry as it is', () => {
    const stored = { name: 18, attachments: ['a.jpg'], tool_uuids: ['tool-1'] };
    const before = JSON.stringify(stored);

    const accessory = read(stored);
    accessory.attachments.push('b.jpg');
    accessory.tool_uuids.push('tool-2');

    expect(JSON.stringify(stored)).toBe(before);
  });
});
