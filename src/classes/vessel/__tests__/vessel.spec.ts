import { IVessel } from '../../../interfaces/vessel/iVessel';
import { Vessel } from '../vessel';

describe('Vessel stored by older versions with null or numbers for text', () => {
  it('reads a number as text, null as the empty default, and keeps the entry', () => {
    const base = JSON.parse(JSON.stringify(new Vessel()));
    const numbered = { ...base, name: 300, weight: 250 };
    const unnamed = { ...base, name: null };
    const before = JSON.stringify([numbered, unnamed]);
    const [first, second] = [new Vessel(), new Vessel()];

    first.initializeByObject(numbered as IVessel);
    second.initializeByObject(unnamed as IVessel);

    expect(first.name).toBe('300');
    expect(first.weight).toBe(250);
    expect(second.name).toBe('');
    expect(JSON.stringify([numbered, unnamed])).toBe(before);
  });
});
