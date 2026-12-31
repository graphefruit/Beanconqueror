import { IBrew } from '../../../interfaces/brew/iBrew';
import { Brew } from '../brew';

// Long used installations keep the grind size of older versions as a number.
describe('Brew read from older stored data', () => {
  function read(values: Record<string, unknown>): Brew {
    const brew = new Brew();
    brew.initializeByObject(values as unknown as IBrew);
    return brew;
  }

  it('takes a grind size stored as a number as text', () => {
    expect(read({ grind_size: 24 }).grind_size).toBe('24');
    expect(read({ grind_size: 2.5 }).grind_size).toBe('2.5');
    expect(read({ grind_size: 0 }).grind_size).toBe('0');
  });

  it('takes a missing grind size as empty', () => {
    expect(read({ grind_size: null }).grind_size).toBe('');
    expect(read({}).grind_size).toBe('');
  });

  it('keeps a grind size stored as text', () => {
    expect(read({ grind_size: ' 1.2.3 ' }).grind_size).toBe(' 1.2.3 ');
  });

  it('keeps the shared accessories it names when it is saved, and stores no list without some', () => {
    const saved = (values: Record<string, unknown>) => {
      const brew = read(values);
      brew.fixDataTypes();
      return JSON.parse(JSON.stringify(brew)) as Record<string, unknown>;
    };

    expect(saved({ accessories: ['accessory-1'] }).accessories).toEqual([
      'accessory-1',
    ]);
    expect('accessories' in saved({ grind_size: 24 })).toBeFalse();
  });

  it('leaves the stored entry as it is', () => {
    const stored = { grind_size: 24 };
    read(stored);
    expect(stored.grind_size).toBe(24);
  });
});
