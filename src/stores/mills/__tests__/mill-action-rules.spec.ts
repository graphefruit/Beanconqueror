import { MILL_ACTION } from '../../../enums/mills/millActions';
import { MILL_CARD_BAR, millMenu } from '../mill-action-rules';

const A = MILL_ACTION;
const roles = (entries: { role: MILL_ACTION }[]) =>
  entries.map((entry) => entry.role);

describe('MILL_CARD_BAR', () => {
  it('offers edit and details on every opened card, never deleting', () => {
    expect(roles([...MILL_CARD_BAR])).toEqual([A.EDIT, A.DETAIL]);
  });
});

describe('millMenu', () => {
  const groups = (entries: { role: MILL_ACTION }[][]) => entries.map(roles);

  it('has details and editing on top, then the brews, then archiving and deleting', () => {
    const entries = millMenu({ finished: false }, { brews: 12 });

    expect(groups(entries)).toEqual([
      [A.DETAIL, A.EDIT],
      [A.SHOW_BREWS],
      [A.ARCHIVE, A.DELETE],
    ]);
    expect(entries[1][0]).toEqual({
      role: A.SHOW_BREWS,
      translationKey: 'POPOVER_SHOW_BREWS',
      icon: 'reorder-three-outline',
      count: 12,
    });
    expect(entries[2][1]).toEqual({
      role: A.DELETE,
      translationKey: 'DELETE',
      icon: 'trash-outline',
      danger: true,
    });
  });

  it('leaves out the details in the detail', () => {
    expect(
      groups(millMenu({ finished: false }, { brews: 12, inDetail: true }))[0],
    ).toEqual([A.EDIT]);
  });

  it('offers restoring instead of archiving for an archived grinder', () => {
    expect(groups(millMenu({ finished: true }, { brews: 3 }))).toEqual([
      [A.DETAIL, A.EDIT],
      [A.SHOW_BREWS],
      [A.UNARCHIVE, A.DELETE],
    ]);
  });

  it('draws restoring with an outline icon of Ionicons, as every entry', () => {
    const icons = [
      ...millMenu({ finished: false }, { brews: 3, merge: true, split: true }),
      ...millMenu({ finished: true }, { brews: 3 }),
    ]
      .flat()
      .map((entry) => entry.icon);

    expect(icons).toContain('arrow-undo-outline');
    for (const icon of icons) {
      expect(icon).toMatch(/^[a-z-]+-outline$/);
      expect(icon).not.toMatch(/^beanconqueror-/);
    }
  });

  it('offers no brews for a grinder without any, and drops the empty group', () => {
    expect(groups(millMenu({ finished: false }, { brews: 0 }))).toEqual([
      [A.DETAIL, A.EDIT],
      [A.ARCHIVE, A.DELETE],
    ]);
  });

  it('treats a damaged archive mark as current, as the list shows it', () => {
    expect(
      groups(millMenu({ finished: undefined }, { brews: 0, merge: true })),
    ).toEqual([[A.DETAIL, A.EDIT], [A.MERGE], [A.ARCHIVE, A.DELETE]]);
    expect(
      groups(millMenu({ finished: null as never }, { brews: 0, merge: true })),
    ).toEqual([[A.DETAIL, A.EDIT], [A.MERGE], [A.ARCHIVE, A.DELETE]]);
  });

  it('offers splitting burrs off and merging after the brews, in that order', () => {
    expect(
      groups(
        millMenu({ finished: false }, { brews: 2, merge: true, split: true }),
      ),
    ).toEqual([
      [A.DETAIL, A.EDIT],
      [A.SHOW_BREWS, A.SPLIT, A.MERGE],
      [A.ARCHIVE, A.DELETE],
    ]);
  });

  it('brings a merged grinder back by splitting only, and merges no archived one', () => {
    expect(
      groups(
        millMenu(
          { finished: true },
          { brews: 0, merge: true, split: true, merged: true },
        ),
      ),
    ).toEqual([[A.DETAIL, A.EDIT], [A.SPLIT], [A.DELETE]]);
  });
});
