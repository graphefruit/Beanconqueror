import { Brew } from '../brew/brew';
import { Mill } from '../mill/mill';
import { Preparation } from '../preparation/preparation';
import { Vessel } from '../vessel/vessel';
import { Water } from '../water/water';

// Long used installations keep some texts as a number or as null.
describe('text fields read from older stored data', () => {
  it('reads the texts of a brew as text', () => {
    const stored = {
      grind_size: 24,
      note: null,
      pressure_profile: 9,
      coffee_type: null,
      coffee_concentration: 1.5,
      brew_quantity: 250,
    };
    const brew = new Brew();
    brew.initializeByObject(stored as never);

    expect(brew.grind_size).toBe('24');
    expect(brew.note).toBe('');
    expect(brew.pressure_profile).toBe('9');
    expect(brew.coffee_type).toBe('');
    expect(brew.coffee_concentration).toBe('1.5');
    expect(brew.brew_quantity).toBe(250);
  });

  it('keeps texts and leaves the stored entry as it is', () => {
    const stored = { grind_size: ' 1.2.3 ', note: null, rating: 4 };
    const brew = new Brew();
    brew.initializeByObject(stored as never);

    expect(brew.grind_size).toBe(' 1.2.3 ');
    expect(stored).toEqual({ grind_size: ' 1.2.3 ', note: null, rating: 4 });
  });

  it('reads the name and note of equipment as text', () => {
    for (const model of [new Mill(), new Water(), new Preparation()]) {
      model.initializeByObject({ name: 7, note: null } as never);
      expect(model.name).withContext(model.constructor.name).toBe('7');
      expect(model.note).withContext(model.constructor.name).toBe('');
    }
    const vessel = new Vessel();
    vessel.initializeByObject({ name: null } as never);
    expect(vessel.name).toBe('');
  });

  it('keeps the defaults for an entry that is gone', () => {
    const water = new Water();
    water.initializeByObject(undefined);
    expect(water.name).toBe('');
    const mill = new Mill();
    mill.initializeByObject(null);
    expect(mill.name).toBe('');
  });
});
