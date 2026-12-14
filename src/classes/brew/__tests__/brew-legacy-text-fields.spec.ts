import { IBrew } from '../../../interfaces/brew/iBrew';
import { Brew } from '../brew';

/** Field types as years old stores on a phone hold them. */
describe('Brew stored by older versions with null or numbers for text', () => {
  const stored = {
    grind_size: 15,
    note: null,
    mill: null,
    grind_weight: 18,
    rating: 4,
    flow_profile: 'brews/a_flow_profile.json',
    cupping: undefined,
    config: { uuid: 'a', unix_timestamp: 1500000000 },
  } as unknown as IBrew;

  function ingested(): Brew {
    const brew = new Brew();
    brew.initializeByObject(stored);
    return brew;
  }

  it('reads them as text, null as the empty default', () => {
    const brew = ingested();

    expect(brew.grind_size).toBe('15');
    expect(brew.grind_size.trim()).toBe('15');
    expect(brew.note).toBe('');
    expect(brew.note.toLowerCase()).toBe('');
    expect(brew.mill).toBe('');
  });

  it('keeps the other stored values and the defaults of missing ones', () => {
    const brew = ingested();

    expect(brew.grind_weight).toBe(18);
    expect(brew.rating).toBe(4);
    expect(brew.flow_profile).toBe('brews/a_flow_profile.json');
    expect(brew.cupping).toEqual(new Brew().cupping);
    expect(brew.cupped_flavor).toEqual(new Brew().cupped_flavor);
  });

  it('leaves the stored entry as it is', () => {
    ingested();

    expect(stored.grind_size as unknown).toBe(15);
    expect(stored.note).toBeNull();
  });
});
