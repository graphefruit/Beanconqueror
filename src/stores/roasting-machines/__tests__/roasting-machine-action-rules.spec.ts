import { ROASTING_MACHINE_ACTION as A } from '../../../enums/roasting-machine/roastingMachineAction';
import { machineCardBar, machineMenu } from '../roasting-machine-action-rules';

const roles = (groups: readonly (readonly { role: A }[])[]) =>
  groups.map((group) => group.map((entry) => entry.role));

describe('roasting machine action rules', () => {
  it('offers edit and details on an opened card, edit and unarchive when archived', () => {
    expect(machineCardBar({ finished: false }).map((e) => e.role)).toEqual([
      A.EDIT,
      A.DETAIL,
    ]);
    expect(machineCardBar({ finished: true }).map((e) => e.role)).toEqual([
      A.EDIT,
      A.UNARCHIVE,
    ]);
    expect(machineCardBar({ finished: true })[1].translationKey).toBe(
      'ROASTING_MACHINE_UNARCHIVE',
    );
  });

  it('groups the sheet: details and edit, then archive and delete', () => {
    expect(roles(machineMenu({ finished: false }, false))).toEqual([
      [A.DETAIL, A.EDIT],
      [A.ARCHIVE, A.DELETE],
    ]);
  });

  it('keeps edit and leaves out details in the detail', () => {
    expect(roles(machineMenu({ finished: true }, true))).toEqual([
      [A.EDIT],
      [A.UNARCHIVE, A.DELETE],
    ]);
  });

  it('draws deleting in the accent', () => {
    const last = machineMenu({ finished: false }, false)[1];
    expect(last[last.length - 1].danger).toBeTrue();
  });

  it('keeps a machine with a damaged archive mark current', () => {
    expect(
      roles(machineMenu({ finished: 'true' as unknown as boolean }, false)),
    ).toEqual([
      [A.DETAIL, A.EDIT],
      [A.ARCHIVE, A.DELETE],
    ]);
  });
});
