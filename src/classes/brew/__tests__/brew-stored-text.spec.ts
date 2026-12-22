import { IBrew } from '../../../interfaces/brew/iBrew';
import { Brew } from '../brew';

/**
 * Older versions stored the grind size also as a number. Read into a brew it
 * is text, so the brew card and imports can trim and compare it; the stored
 * entry stays as it is.
 */
describe('Brew grind size of older data', () => {
  function read(stored: Record<string, unknown>): Brew {
    const brew = new Brew();
    brew.initializeByObject(stored as unknown as IBrew);
    return brew;
  }

  it('reads a number as text and leaves the stored entry', () => {
    const stored = { grind_size: 15 };

    expect(read(stored).grind_size).toBe('15');
    expect(stored.grind_size).toBe(15);
  });

  it('reads null as empty and keeps text', () => {
    expect(read({ grind_size: null }).grind_size).toBe('');
    expect(read({ grind_size: '2.5' }).grind_size).toBe('2.5');
    expect(read({}).grind_size).toBe('');
  });
});
