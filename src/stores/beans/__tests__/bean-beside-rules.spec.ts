import { beanBeside, BesideList, rowHolds } from '../bean-beside-rules';
import { BeanRow } from '../bean-list-rules';

interface TestBean {
  readonly config: { readonly uuid: string };
  readonly finished: boolean;
}

function bean(uuid: string, finished = false): TestBean {
  return { config: { uuid }, finished };
}

/** The cards of `groups`, each of one bean or of the portions of a bag. */
function list(
  groups: readonly string[][],
  stored: readonly TestBean[],
): BesideList<TestBean> {
  const byUuid = new Map(stored.map((one) => [one.config.uuid, one]));
  return {
    rows: groups.map((uuids): BeanRow<TestBean> => {
      const beans = uuids.map((uuid) => byUuid.get(uuid));
      return {
        key: uuids.join('-'),
        bean: beans[0],
        portions: beans.length > 1 ? beans : [],
      };
    }),
    stored: byUuid,
  };
}

/** The cards of `groups`, several beans on one being bags of one coffee. */
function packList(
  groups: readonly string[][],
  stored: readonly TestBean[],
): BesideList<TestBean> {
  const { rows, stored: byUuid } = list(groups, stored);
  return {
    rows: rows.map(({ portions, ...row }) => ({
      ...row,
      portions: [],
      ...(portions.length
        ? {
            packs: {
              group: 'packs',
              beans: portions,
              total: { packs: portions.length, portions: 0 },
            },
          }
        : {}),
    })),
    stored: byUuid,
  };
}

describe('the bean beside the list', () => {
  const all = ['a', 'b', 'c'].map((uuid) => bean(uuid));
  const full = list([['a'], ['b'], ['c']], all);

  it('is the one of the first card at first, none for an empty list', () => {
    expect(beanBeside(full, undefined)).toBe('a');
    expect(beanBeside(list([], all), undefined)).toBeUndefined();
  });

  it('stays while only the search or the filters hide its card', () => {
    const before = { uuid: 'b', list: full };
    expect(beanBeside(list([['c']], all), before)).toBe('b');
    expect(beanBeside(list([], all), before)).toBe('b');
  });

  it('gives way to the next one once it is archived out of the list, the last one to the one before', () => {
    const archived = (uuid: string) =>
      all.map((one) => (one.config.uuid === uuid ? bean(uuid, true) : one));

    expect(
      beanBeside(list([['a'], ['c']], archived('b')), {
        uuid: 'b',
        list: full,
      }),
    ).toBe('c');
    expect(
      beanBeside(list([['a'], ['b']], archived('c')), {
        uuid: 'c',
        list: full,
      }),
    ).toBe('b');
    // The archive shows it still.
    expect(
      beanBeside(list([['a'], ['c'], ['b']], archived('b')), {
        uuid: 'b',
        list: full,
      }),
    ).toBe('b');
  });

  it('gives way to the next one that is left once it is deleted', () => {
    const before = { uuid: 'a', list: full };
    expect(beanBeside(list([['c']], [all[2]]), before)).toBe('c');
    expect(beanBeside(list([], []), before)).toBeUndefined();
  });

  it('goes on with the next portion of its bag', () => {
    const before = { uuid: 'b', list: list([['a'], ['b', 'c']], all) };
    expect(beanBeside(list([['a'], ['c']], [all[0], all[2]]), before)).toBe(
      'c',
    );
  });

  it('stays in stock when it is taken back from an archive that alone is listed', () => {
    const old = [bean('a', true), bean('b', true)];
    const before = { uuid: 'a', list: list([['a'], ['b']], old) };
    expect(beanBeside(list([['b']], [bean('a'), old[1]]), before)).toBe('a');
  });

  it('finds each of several bags on their card, and goes on to the next of them', () => {
    const before = packList([['a', 'b', 'c'], ['d']], [...all, bean('d')]);
    expect(rowHolds(before.rows[0], 'b')).toBeTrue();
    expect(rowHolds(before.rows[1], 'b')).toBeFalse();

    const archived = [bean('a'), bean('b', true), bean('c'), bean('d')];
    expect(
      beanBeside(packList([['a', 'c'], ['d']], archived), {
        uuid: 'b',
        list: before,
      }),
    ).toBe('c');
  });
});
