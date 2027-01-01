import { IBean } from '../../../interfaces/bean/iBean';
import {
  declinedAfter,
  declinedBagEntry,
  declinedOfBags,
} from '../pack-suggestion-rules';

const bean = (uuid: string, frozenGroupId = '') =>
  ({ config: { uuid, unix_timestamp: 0 }, frozenGroupId }) as Pick<
    IBean,
    'config' | 'frozenGroupId'
  >;

describe('pack-suggestion-rules', () => {
  it('names a bag by its portions, else by its bean', () => {
    expect(declinedBagEntry(bean('a'))).toBe('bag:a');
    expect(declinedBagEntry(bean('a', 'portions'))).toBe('bag:portions');
  });

  it('knows a declined bag also after it was split in portions', () => {
    const declined = ['name:kiambu', 'bag:a', 'bag:portions', 'bag:b'];

    expect(
      declinedOfBags(declined, [bean('a', 'portions'), bean('c', 'portions')]),
    ).toEqual(['bag:a', 'bag:portions']);
  });

  it('keeps names, adds an entry once and drops bags that are gone', () => {
    expect(
      declinedAfter(
        ['name:kiambu', 'bag:gone', 'bag:a', 'bag:b'],
        { added: ['bag:a', 'bag:c', 'bag:c'], removed: ['bag:b'] },
        [bean('a'), bean('b'), bean('c')],
      ),
    ).toEqual(['name:kiambu', 'bag:a', 'bag:c']);
  });
});
