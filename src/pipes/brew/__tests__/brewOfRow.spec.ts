import { Brew } from '../../../classes/brew/brew';
import { toListRows } from '../../../stores/brews/brew-list-rules';
import { BrewOfRowPipe } from '../brewOfRow';

describe('BrewOfRowPipe', () => {
  const pipe = new BrewOfRowPipe();
  const stored = () => ({
    favourite: false,
    mill: 'mill',
    config: { uuid: 'a', unix_timestamp: 1 },
  });

  it('keeps the brew of a row while the row and what it is shown with stay', () => {
    const entry = stored();
    const [row] = toListRows([entry]);
    const shownWith = { settings: {}, references: {}, waters: [], vessels: [] };
    const brew = pipe.transform(row, shownWith);
    brew.mill = 'changed';

    expect(brew).toBeInstanceOf(Brew);
    expect(new BrewOfRowPipe().transform(row, shownWith)).toBe(brew);
    // A copy: the stored entry stays as it is.
    expect(entry.mill).toBe('mill');
  });

  it('builds the brew again for rows built anew from the same stored entry', () => {
    // A failed save puts the entry back that the card had changed in place.
    const entry = stored();
    const shownWith = { settings: {}, references: {}, waters: [], vessels: [] };
    const before = pipe.transform(toListRows([entry])[0], shownWith);
    before.favourite = true;

    const after = pipe.transform(toListRows([entry])[0], shownWith);

    expect(after).not.toBe(before);
    expect(after.favourite).toBeFalse();
  });

  it('shows a repair of the stored entry made in place', () => {
    const entry = stored();
    const shownWith = { settings: {}, references: {}, waters: [], vessels: [] };
    pipe.transform(toListRows([entry])[0], shownWith);
    entry.mill = 'standard';

    expect(pipe.transform(toListRows([entry])[0], shownWith).mill).toBe(
      'standard',
    );
  });

  it('builds the brew again when what it is shown with changes', () => {
    const [row] = toListRows([stored()]);
    const parts = { settings: {}, references: {}, waters: [], vessels: [] };
    const before = pipe.transform(row, parts);

    expect(pipe.transform(row, { ...parts, settings: {} })).not.toBe(before);
  });

  it('builds the brew again when the vessels change', () => {
    // A vessel edited elsewhere shows at once on every card.
    const [row] = toListRows([stored()]);
    const parts = { settings: {}, references: {}, waters: [], vessels: [] };
    const before = pipe.transform(row, parts);

    expect(pipe.transform(row, { ...parts, vessels: [] })).not.toBe(before);
  });

  it('keeps the brew of a row that two views show with the same parts', () => {
    const [row] = toListRows([stored()]);
    const parts = { settings: {}, references: {}, waters: [], vessels: [] };
    const page = pipe.transform(row, { ...parts });

    expect(pipe.transform(row, { ...parts })).toBe(page);
  });
});
