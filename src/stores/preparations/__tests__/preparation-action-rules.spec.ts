import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { PREPARATION_ACTION } from '../../../enums/preparations/preparationAction';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import {
  PreparationActionEntry,
  preparationBar,
  preparationFoot,
  preparationMenu,
  PreparationRole,
  toolMenu,
} from '../preparation-action-rules';

const A = PREPARATION_ACTION;

function prep(
  device: PreparationDeviceType = PreparationDeviceType.NONE,
  fields: {
    finished?: boolean;
    apiVersion?: string;
    espresso?: boolean;
    photos?: number;
  } = {},
) {
  return {
    finished: fields.finished ?? false,
    type: fields.espresso
      ? PREPARATION_TYPES.PORTAFILTER
      : PREPARATION_TYPES.V60,
    style_type: fields.espresso
      ? PREPARATION_STYLE_TYPE.ESPRESSO
      : PREPARATION_STYLE_TYPE.POUR_OVER,
    attachments: Array.from({ length: fields.photos ?? 0 }, String),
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

describe('preparationFoot', () => {
  it('has the main action, none for an archived method', () => {
    expect(preparationFoot(prep())?.role).toBe('BREW');
    expect(preparationFoot(prep(PreparationDeviceType.SANREMO_YOU))?.role).toBe(
      'BARISTA',
    );
    expect(
      preparationFoot(prep(PreparationDeviceType.NONE, { finished: true })),
    ).toBeUndefined();
  });
});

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
      [A.SHOW_BREWS, 'BREW', A.REPEAT, A.CUSTOM_PARAMETERS],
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

  // Nothing of the former menu falls away: fields, photos and the
  // machine, which the detail shows as rows of its own.
  it('opens the fields, the photos and the machine of a method, except in its detail', () => {
    const espresso = prep(PreparationDeviceType.NONE, {
      espresso: true,
      photos: 2,
    });
    const menu = preparationMenu(espresso, { brews: 0, power: 'checking' });

    expect(groups(menu)[1]).toEqual([
      'BREW',
      A.REPEAT,
      A.CUSTOM_PARAMETERS,
      A.PHOTO_GALLERY,
      A.CONNECT_DEVICE,
    ]);
    expect(menu[1].slice(2)).toEqual([
      {
        role: A.CUSTOM_PARAMETERS,
        translationKey: 'PREPARATION_DETAIL_FIELDS',
        icon: 'options-outline',
      },
      {
        role: A.PHOTO_GALLERY,
        translationKey: 'POPOVER_BREWS_OPTION_PHOTO_GALLERY',
        icon: 'images-outline',
      },
      {
        role: A.CONNECT_DEVICE,
        translationKey: 'PREPARATION_FORM_CONNECT',
        icon: 'link-outline',
      },
    ]);
    expect(
      groups(
        preparationMenu(espresso, {
          brews: 0,
          power: 'checking',
          inDetail: true,
        }),
      )[1],
    ).toEqual(['BREW', A.REPEAT]);
  });

  it('offers a machine as the detail does: set up when there is one, connect only a method that can have one', () => {
    const roles = (preparation: ReturnType<typeof prep>) =>
      groups(preparationMenu(preparation, { brews: 0, power: 'checking' }))[1];

    expect(roles(prep(PreparationDeviceType.MOVE2))).toContain(
      A.EDIT_DEVICE_CONNECTION,
    );
    expect(
      preparationMenu(prep(PreparationDeviceType.MOVE2), {
        brews: 0,
        power: 'checking',
      })[1].find((entry) => entry.role === A.EDIT_DEVICE_CONNECTION)
        ?.translationKey,
    ).toBe('PREPARATION_DETAIL_MACHINE_SETTINGS');
    expect(
      roles(prep(PreparationDeviceType.MOVE2, { finished: true })),
    ).toContain(A.EDIT_DEVICE_CONNECTION);
    // A filter method has no machine to connect.
    expect(roles(prep())).not.toContain(A.CONNECT_DEVICE);
    expect(roles(prep())).not.toContain(A.PHOTO_GALLERY);
  });

  // The former menu offered the connection by the preset style of the type,
  // also for an archived method and for one with a style of its own.
  it('offers to connect every method of an espresso type, as the former menu did', () => {
    const roles = (preparation: ReturnType<typeof prep>) =>
      groups(preparationMenu(preparation, { brews: 0, power: 'checking' }))[1];

    expect(
      roles(
        prep(PreparationDeviceType.NONE, { espresso: true, finished: true }),
      ),
    ).toContain(A.CONNECT_DEVICE);
    expect(
      roles({ ...prep(), type: PREPARATION_TYPES.CUSTOM_PREPARATION }),
    ).toContain(A.CONNECT_DEVICE);
    expect(roles({ ...prep(), type: PREPARATION_TYPES.FLAIR })).toContain(
      A.CONNECT_DEVICE,
    );
  });

  it('switches a Sanremo YOU on in standby and to standby when on', () => {
    const sanremo = prep(PreparationDeviceType.SANREMO_YOU);

    expect(
      groups(preparationMenu(sanremo, { brews: 2, power: 'off' }))[1],
    ).toEqual([
      A.SHOW_BREWS,
      'BARISTA',
      A.REPEAT,
      A.CUSTOM_PARAMETERS,
      A.EDIT_DEVICE_CONNECTION,
      A.TURN_MACHINE_ON,
    ]);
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
      [A.SHOW_BREWS, A.REPEAT, A.CUSTOM_PARAMETERS, A.EDIT_DEVICE_CONNECTION],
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

describe('preparationMenu order', () => {
  it('keeps every entry in its group and place', () => {
    const espresso = prep(PreparationDeviceType.SANREMO_YOU, { photos: 1 });
    expect(
      groups(preparationMenu(espresso, { brews: 2, power: 'off' })),
    ).toEqual([
      [A.DETAIL, A.EDIT],
      [
        A.SHOW_BREWS,
        'BARISTA',
        A.REPEAT,
        A.CUSTOM_PARAMETERS,
        A.PHOTO_GALLERY,
        A.EDIT_DEVICE_CONNECTION,
        A.TURN_MACHINE_ON,
      ],
      [A.ARCHIVE, A.DELETE],
    ]);
    expect(
      groups(
        preparationMenu(prep(PreparationDeviceType.NONE, { espresso: true }), {
          brews: 0,
          power: 'checking',
        }),
      ),
    ).toEqual([
      [A.DETAIL, A.EDIT],
      ['BREW', A.REPEAT, A.CUSTOM_PARAMETERS, A.CONNECT_DEVICE],
      [A.ARCHIVE, A.DELETE],
    ]);
    expect(
      groups(
        preparationMenu(prep(PreparationDeviceType.NONE, { finished: true }), {
          brews: 1,
          power: 'checking',
          inDetail: true,
        }),
      ),
    ).toEqual([[A.EDIT], [A.SHOW_BREWS, A.REPEAT], ['UNARCHIVE', A.DELETE]]);
    expect(groups(toolMenu({ archived: false }))).toEqual([
      [A.EDIT],
      [A.ARCHIVE, A.DELETE],
    ]);
    expect(groups(toolMenu({ archived: true }))).toEqual([
      [A.EDIT],
      ['UNARCHIVE', A.DELETE],
    ]);
  });
});
