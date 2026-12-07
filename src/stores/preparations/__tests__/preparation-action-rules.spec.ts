import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { PREPARATION_ACTION } from '../../../enums/preparations/preparationAction';
import {
  PreparationActionEntry,
  preparationBar,
  preparationMenu,
  PreparationRole,
  toolMenu,
} from '../preparation-action-rules';

const A = PREPARATION_ACTION;

function prep(
  device: PreparationDeviceType = PreparationDeviceType.NONE,
  fields: { finished?: boolean; apiVersion?: string } = {},
) {
  return {
    finished: fields.finished ?? false,
    connectedPreparationDevice: {
      type: device,
      customParams:
        fields.apiVersion === undefined
          ? {}
          : { apiVersion: fields.apiVersion },
    },
  };
}

const roles = (entries: readonly PreparationActionEntry[]): PreparationRole[] =>
  entries.map((entry) => entry.role);
const groups = (menu: readonly (readonly PreparationActionEntry[])[]) =>
  menu.map(roles);

describe('preparationBar', () => {
  it('offers editing and brewing on a card of a method', () => {
    expect(roles(preparationBar(prep()))).toEqual([A.EDIT, 'BREW']);
  });

  it('brews in barista mode with a Sanremo YOU, the only machine it has', () => {
    expect(
      roles(preparationBar(prep(PreparationDeviceType.SANREMO_YOU))),
    ).toEqual([A.EDIT, 'BARISTA']);
    expect(roles(preparationBar(prep(PreparationDeviceType.MOVE2)))).toEqual([
      A.EDIT,
      'BREW',
    ]);
  });

  it('brings an archived method back instead of brewing', () => {
    const bar = preparationBar(
      prep(PreparationDeviceType.SANREMO_YOU, { finished: true }),
    );

    expect(roles(bar)).toEqual([A.EDIT, 'UNARCHIVE']);
  });
});

describe('preparationMenu', () => {
  it('has details and editing on top, then the brews, then archiving and deleting', () => {
    expect(
      groups(preparationMenu(prep(), { brews: 412, power: 'checking' })),
    ).toEqual([
      [A.DETAIL, A.EDIT],
      [A.SHOW_BREWS, 'BREW', A.REPEAT],
      [A.ARCHIVE, A.DELETE],
    ]);
  });

  it('names the number of brews and marks deleting', () => {
    const menu = preparationMenu(prep(), { brews: 412, power: 'checking' });

    expect(menu[1][0]).toEqual({
      role: A.SHOW_BREWS,
      translationKey: 'POPOVER_SHOW_BREWS',
      icon: 'reorder-three-outline',
      count: 412,
    });
    expect(menu[2][1].danger).toBeTrue();
    expect(menu[2][0].danger).toBeUndefined();
  });

  it('offers no brews without any, and no details in the detail', () => {
    expect(
      groups(
        preparationMenu(prep(), {
          brews: 0,
          power: 'checking',
          inDetail: true,
        }),
      ),
    ).toEqual([[A.EDIT], ['BREW', A.REPEAT], [A.ARCHIVE, A.DELETE]]);
  });

  it('switches a Sanremo YOU on in standby and to standby when on', () => {
    const sanremo = prep(PreparationDeviceType.SANREMO_YOU);

    expect(
      groups(preparationMenu(sanremo, { brews: 2, power: 'off' }))[1],
    ).toEqual([A.SHOW_BREWS, 'BARISTA', A.REPEAT, A.TURN_MACHINE_ON]);
    expect(
      groups(preparationMenu(sanremo, { brews: 2, power: 'on' }))[1],
    ).toContain(A.TURN_MACHINE_OFF);
  });

  it('offers no switch while the state is not known or the machine does not answer', () => {
    const sanremo = prep(PreparationDeviceType.SANREMO_YOU);
    for (const power of ['checking', 'offline'] as const) {
      const menu = groups(preparationMenu(sanremo, { brews: 0, power }));

      expect(menu[1]).not.toContain(A.TURN_MACHINE_ON);
      expect(menu[1]).not.toContain(A.TURN_MACHINE_OFF);
    }
  });

  it('switches a Xenia only with its second API, and never a Move 2', () => {
    const v1 = prep(PreparationDeviceType.XENIA, { apiVersion: 'V1' });
    const v2 = prep(PreparationDeviceType.XENIA, { apiVersion: 'V2' });
    const move2 = prep(PreparationDeviceType.MOVE2);

    expect(
      groups(preparationMenu(v1, { brews: 0, power: 'off' }))[1],
    ).not.toContain(A.TURN_MACHINE_ON);
    expect(
      groups(preparationMenu(v2, { brews: 0, power: 'off' }))[1],
    ).toContain(A.TURN_MACHINE_ON);
    expect(
      groups(preparationMenu(move2, { brews: 0, power: 'off' }))[1],
    ).not.toContain(A.TURN_MACHINE_ON);
  });

  it('brings an archived method back and does not brew with it', () => {
    const archived = prep(PreparationDeviceType.SANREMO_YOU, {
      finished: true,
    });

    expect(
      groups(preparationMenu(archived, { brews: 3, power: 'off' })),
    ).toEqual([
      [A.DETAIL, A.EDIT],
      [A.SHOW_BREWS, A.REPEAT],
      ['UNARCHIVE', A.DELETE],
    ]);
  });
});

describe('the icons of the sheets', () => {
  it('are outlines of Ionicons, restoring too', () => {
    const icons = [
      ...preparationMenu(prep(PreparationDeviceType.SANREMO_YOU), {
        brews: 3,
        power: 'off',
      }),
      ...preparationMenu(prep(PreparationDeviceType.SANREMO_YOU), {
        brews: 3,
        power: 'on',
      }),
      ...preparationMenu(prep(PreparationDeviceType.NONE, { finished: true }), {
        brews: 3,
        power: 'off',
      }),
      ...toolMenu({ archived: false }),
      ...toolMenu({ archived: true }),
      [...preparationBar(prep(PreparationDeviceType.NONE, { finished: true }))],
    ]
      .flat()
      .map((entry) => entry.icon);

    expect(icons).toContain('arrow-undo-outline');
    for (const icon of icons) {
      expect(icon).toMatch(/^[a-z-]+-outline$/);
    }
  });
});

describe('toolMenu', () => {
  const groups = (menu: PreparationActionEntry[][]) => menu.map(roles);

  it('edits an accessory on top, then archives or deletes it', () => {
    expect(groups(toolMenu({ archived: false }))).toEqual([
      [A.EDIT],
      [A.ARCHIVE, A.DELETE],
    ]);
  });

  it('brings an archived accessory back instead of archiving it', () => {
    const menu = toolMenu({ archived: true });

    expect(groups(menu)).toEqual([[A.EDIT], ['UNARCHIVE', A.DELETE]]);
    expect(menu[1][0].translationKey).toBe('PREPARATION_UNARCHIVE');
    expect(menu[1][1].danger).toBeTrue();
  });
});
