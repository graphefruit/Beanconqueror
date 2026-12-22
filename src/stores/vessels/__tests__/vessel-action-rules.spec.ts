import { VESSEL_ACTION } from '../../../enums/vessel/vesselActions';
import { VESSEL_CARD_BAR, vesselMenu } from '../vessel-action-rules';

const roles = (groups: { role: VESSEL_ACTION }[][]) =>
  groups.map((group) => group.map((entry) => entry.role));

describe('vesselMenu', () => {
  it('offers details, editing, the brews, merging, archiving and deleting last', () => {
    const groups = vesselMenu({ finished: false }, { brews: 3, merge: true });

    expect(roles(groups)).toEqual([
      [VESSEL_ACTION.DETAIL, VESSEL_ACTION.EDIT],
      [VESSEL_ACTION.SHOW_BREWS, VESSEL_ACTION.MERGE],
      [VESSEL_ACTION.ARCHIVE, VESSEL_ACTION.DELETE],
    ]);
    expect(groups[1][0].count).toBe(3);
    expect(groups[2][1].danger).toBe(true);
  });

  it('leaves out an empty group, and details in the detail', () => {
    expect(
      roles(
        vesselMenu(
          { finished: false },
          { brews: 0, merge: false, inDetail: true },
        ),
      ),
    ).toEqual([
      [VESSEL_ACTION.EDIT],
      [VESSEL_ACTION.ARCHIVE, VESSEL_ACTION.DELETE],
    ]);
  });

  it('restores an archived vessel, which is not merged into', () => {
    expect(
      roles(vesselMenu({ finished: true }, { brews: 1, merge: true })),
    ).toEqual([
      [VESSEL_ACTION.DETAIL, VESSEL_ACTION.EDIT],
      [VESSEL_ACTION.SHOW_BREWS],
      [VESSEL_ACTION.UNARCHIVE, VESSEL_ACTION.DELETE],
    ]);
  });

  it('has edit and details on the opened card', () => {
    expect(VESSEL_CARD_BAR.map((entry) => entry.role)).toEqual([
      VESSEL_ACTION.EDIT,
      VESSEL_ACTION.DETAIL,
    ]);
  });
});

describe('vesselMenu order', () => {
  const A = VESSEL_ACTION;

  it('keeps every entry in its group and place', () => {
    expect(
      roles(vesselMenu({ finished: false }, { brews: 3, merge: true })),
    ).toEqual([
      [A.DETAIL, A.EDIT],
      [A.SHOW_BREWS, A.MERGE],
      [A.ARCHIVE, A.DELETE],
    ]);
    expect(
      roles(
        vesselMenu(
          { finished: true },
          { brews: 0, merge: true, inDetail: true },
        ),
      ),
    ).toEqual([[A.EDIT], [A.UNARCHIVE, A.DELETE]]);
  });
});
