import { MILL_ACTION } from '../../../enums/mills/millActions';
import { MILL_CARD_BAR, millActions } from '../mill-action-rules';

const A = MILL_ACTION;
const roles = (entries: { role: MILL_ACTION }[]) =>
  entries.map((entry) => entry.role);

describe('MILL_CARD_BAR', () => {
  it('offers edit and details on every opened card, never deleting', () => {
    expect(roles([...MILL_CARD_BAR])).toEqual([A.EDIT, A.DETAIL]);
  });
});

describe('millActions', () => {
  it('offers the brews with their number, archiving and deleting on a card', () => {
    const entries = millActions({ finished: false }, { brews: 12 });

    expect(roles(entries)).toEqual([A.SHOW_BREWS, A.ARCHIVE, A.DELETE]);
    expect(entries[0]).toEqual({
      role: A.SHOW_BREWS,
      translationKey: 'POPOVER_SHOW_BREWS',
      icon: 'beanconqueror-brew',
      count: 12,
    });
  });

  it('offers restoring instead of archiving for an archived grinder', () => {
    expect(roles(millActions({ finished: true }, { brews: 3 }))).toEqual([
      A.SHOW_BREWS,
      A.UNARCHIVE,
      A.DELETE,
    ]);
  });

  it('offers no brews for a grinder without any', () => {
    expect(roles(millActions({ finished: false }, { brews: 0 }))).toEqual([
      A.ARCHIVE,
      A.DELETE,
    ]);
  });

  it('offers neither archiving nor restoring for a damaged archive mark', () => {
    expect(roles(millActions({ finished: undefined }, { brews: 0 }))).toEqual([
      A.DELETE,
    ]);
  });

  it('offers splitting burrs off and merging before deleting', () => {
    expect(
      roles(
        millActions(
          { finished: false },
          { brews: 2, merge: true, split: true },
        ),
      ),
    ).toEqual([A.SHOW_BREWS, A.ARCHIVE, A.SPLIT, A.MERGE, A.DELETE]);
  });

  it('brings a merged grinder back by splitting only, and merges no archived one', () => {
    expect(
      roles(
        millActions(
          { finished: true },
          { brews: 0, merge: true, split: true, merged: true },
        ),
      ),
    ).toEqual([A.SPLIT, A.DELETE]);
  });
});
