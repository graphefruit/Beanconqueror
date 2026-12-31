import { AccessoryKind } from '../../../interfaces/accessory/iAccessory';
import { accessoryKind } from '../accessory-rules';

describe('accessoryKind', () => {
  const kindOf = (kind: unknown) =>
    accessoryKind({ kind: kind as AccessoryKind });

  it('is the stored kind when this version knows it', () => {
    expect(kindOf('general')).toBe('general');
    expect(kindOf('espresso')).toBe('espresso');
    expect(kindOf('filter')).toBe('filter');
  });

  it('is general for a kind of a newer version and for no kind', () => {
    for (const kind of ['cold-brew', '', null, undefined, 3]) {
      expect(kindOf(kind)).withContext(String(kind)).toBe('general');
    }
  });
});
