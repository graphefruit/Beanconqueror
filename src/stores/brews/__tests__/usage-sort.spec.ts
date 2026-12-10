import { EquipmentUsage } from '../brew-usage.store';
import { sortedByUse } from '../usage-sort';

const entry = (name: string) => ({ name, config: { uuid: name } });

const used = (brews: number, at: number) =>
  ({
    brews,
    lastBrew: { config: { unix_timestamp: at } },
  }) as unknown as EquipmentUsage;

describe('sortedByUse', () => {
  const entries = [entry('Volvic'), entry('Brita'), entry('Tap')];
  const usage = new Map([
    ['Volvic', used(2, 300)],
    ['Tap', used(40, 100)],
  ]);
  const names = (list: readonly { name: string }[]) =>
    list.map((one) => one.name);

  it('sorts by name, A to Z or Z to A', () => {
    expect(names(sortedByUse(entries, usage, 'name', false))).toEqual([
      'Brita',
      'Tap',
      'Volvic',
    ]);
    expect(names(sortedByUse(entries, usage, 'name', true))).toEqual([
      'Volvic',
      'Tap',
      'Brita',
    ]);
  });

  it('sorts by the brews, most first, then by name', () => {
    expect(names(sortedByUse(entries, usage, 'brews', false))).toEqual([
      'Tap',
      'Volvic',
      'Brita',
    ]);
  });

  it('sorts by the last use, an unused entry last, or first reversed', () => {
    expect(names(sortedByUse(entries, usage, 'lastUsed', false))).toEqual([
      'Volvic',
      'Tap',
      'Brita',
    ]);
    expect(names(sortedByUse(entries, usage, 'lastUsed', true))).toEqual([
      'Brita',
      'Tap',
      'Volvic',
    ]);
  });

  it('takes an entry without a name, as stored data may have it, as named ""', () => {
    const nameless = { config: { uuid: 'x' } } as unknown as ReturnType<
      typeof entry
    >;
    expect(
      sortedByUse([entry('Brita'), nameless], new Map(), 'lastUsed', false),
    ).toEqual([nameless, entry('Brita')]);
  });

  it('leaves the entries it was given as they were', () => {
    sortedByUse(entries, usage, 'brews', false);
    expect(names(entries)).toEqual(['Volvic', 'Brita', 'Tap']);
  });
});
