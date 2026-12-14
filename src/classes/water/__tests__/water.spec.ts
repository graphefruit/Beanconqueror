import { IWater } from '../../../interfaces/water/iWater';
import { Water } from '../water';

describe('Water stored by older versions with null or numbers for text', () => {
  it('reads them as text, null as the empty default, and keeps the entry', () => {
    const stored = {
      ...JSON.parse(JSON.stringify(new Water())),
      name: 2024,
      note: null,
      calcium: 12,
    };
    const before = JSON.stringify(stored);
    const water = new Water();

    water.initializeByObject(stored as IWater);

    expect(water.name).toBe('2024');
    expect(water.note).toBe('');
    expect(water.calcium).toBe(12);
    expect(JSON.stringify(stored)).toBe(before);
  });
});
