import { WATER_ACTION } from '../../../enums/water/waterActions';
import { waterCardBar, waterMenu } from '../water-action-rules';

const A = WATER_ACTION;
const roles = (entries: readonly { role: WATER_ACTION }[]) =>
  entries.map((entry) => entry.role);
const groups = (entries: { role: WATER_ACTION }[][]) => entries.map(roles);

describe('waterCardBar', () => {
  it('offers edit and details, the main action of a water (V5 T1), never deleting', () => {
    expect(roles(waterCardBar({ finished: false }))).toEqual([
      A.EDIT,
      A.DETAIL,
    ]);
  });

  it('offers edit and restoring for an archived water (V4 K3)', () => {
    const bar = waterCardBar({ finished: true });
    expect(roles(bar)).toEqual([A.EDIT, A.UNARCHIVE]);
    expect(bar[1].translationKey).toBe('WATER_UNARCHIVE');
  });
});

describe('waterMenu', () => {
  it('has details and editing on top, then the brews and duplicating, then archiving and deleting (V4 K3)', () => {
    const entries = waterMenu({ finished: false }, { brews: 1204 });

    expect(groups(entries)).toEqual([
      [A.DETAIL, A.EDIT],
      [A.SHOW_BREWS, A.DUPLICATE],
      [A.ARCHIVE, A.DELETE],
    ]);
    expect(entries[1][0]).toEqual({
      role: A.SHOW_BREWS,
      translationKey: 'POPOVER_SHOW_BREWS',
      icon: 'reorder-three-outline',
      count: 1204,
    });
    expect(entries[2][1]).toEqual({
      role: A.DELETE,
      translationKey: 'DELETE',
      icon: 'trash-outline',
      danger: true,
    });
  });

  it('leaves out the brews without any and the details in the detail', () => {
    expect(
      groups(waterMenu({ finished: false }, { brews: 0, inDetail: true })),
    ).toEqual([[A.EDIT], [A.DUPLICATE], [A.ARCHIVE, A.DELETE]]);
  });

  it('offers changing the photo next to editing in the detail of a water with a photo (V5-12)', () => {
    const entries = waterMenu(
      { finished: false, attachments: ['a.jpg'] },
      { brews: 0, inDetail: true },
    );

    expect(groups(entries)[0]).toEqual([A.EDIT, A.PHOTO_CHANGE]);
    expect(entries[0][1]).toEqual({
      role: A.PHOTO_CHANGE,
      translationKey: 'WATER_PHOTO_CHANGE',
      icon: 'camera-outline',
    });
  });

  it('offers changing the photo neither without a photo nor on the card, where the detail adds one', () => {
    expect(
      groups(
        waterMenu(
          { finished: false, attachments: [] },
          { brews: 0, inDetail: true },
        ),
      )[0],
    ).toEqual([A.EDIT]);
    expect(
      groups(
        waterMenu({ finished: false, attachments: ['a.jpg'] }, { brews: 0 }),
      )[0],
    ).toEqual([A.DETAIL, A.EDIT]);
  });

  it('offers restoring instead of archiving for an archived water, a truthy mark counting as archived', () => {
    expect(groups(waterMenu({ finished: true }, { brews: 3 }))).toEqual([
      [A.DETAIL, A.EDIT],
      [A.SHOW_BREWS, A.DUPLICATE],
      [A.UNARCHIVE, A.DELETE],
    ]);
    const damaged = { finished: 1 as unknown as boolean };
    expect(groups(waterMenu(damaged, { brews: 0 }))[2]).toEqual([
      A.UNARCHIVE,
      A.DELETE,
    ]);
  });

  it('draws every entry with an outline icon of Ionicons', () => {
    const icons = [
      ...waterMenu({ finished: false }, { brews: 3 }),
      ...waterMenu({ finished: true }, { brews: 3 }),
    ]
      .flat()
      .map((entry) => entry.icon);
    expect(icons.every((icon) => icon.endsWith('-outline'))).toBeTrue();
  });
});

describe('waterMenu order', () => {
  it('keeps every entry in its group and place', () => {
    expect(groups(waterMenu({ finished: false }, { brews: 4 }))).toEqual([
      [A.DETAIL, A.EDIT],
      [A.SHOW_BREWS, A.DUPLICATE],
      [A.ARCHIVE, A.DELETE],
    ]);
    expect(
      groups(
        waterMenu(
          { finished: true, attachments: ['a.jpg'] },
          { brews: 0, inDetail: true },
        ),
      ),
    ).toEqual([
      [A.EDIT, A.PHOTO_CHANGE],
      [A.DUPLICATE],
      [A.UNARCHIVE, A.DELETE],
    ]);
  });
});
