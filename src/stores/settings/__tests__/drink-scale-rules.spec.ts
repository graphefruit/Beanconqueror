import { BluetoothTypes, ScaleType } from '../../../classes/devices/types';
import { Settings } from '../../../classes/settings/settings';
import { IKnownBluetoothDevice } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { ScaleRole } from '../../../interfaces/settings/iScaleSetup';
import { ISettings } from '../../../interfaces/settings/iSettings';
import {
  drinkScalePatch,
  drinkScaleWays,
  takesDrinkScale,
  withDeviceDrinkScale,
} from '../drink-scale-rules';
import { rolePatch } from '../scale-role-rules';
import { applyPatch } from '../settings-rules';

const LUNAR = 'AA:BB:CC:DD:EE:01';
const BOOKOO = 'AA:BB:CC:DD:EE:02';
const FELICITA = 'AA:BB:CC:DD:EE:03';
const TIMEMORE = 'AA:BB:CC:DD:EE:04';
const TYPES: Readonly<Record<string, ScaleType>> = {
  [LUNAR]: ScaleType.LUNAR,
  [BOOKOO]: ScaleType.BOKOOSCALE,
  [FELICITA]: ScaleType.FELICITA,
  [TIMEMORE]: ScaleType.TIMEMORESCALE,
};

function known(
  id: string,
  fields: Partial<IKnownBluetoothDevice> = {},
): IKnownBluetoothDevice {
  return {
    kind: BluetoothTypes.SCALE,
    type: TYPES[id],
    id,
    name: '',
    label: '',
    last_connected: 1,
    platform: 'android',
    ...fields,
  };
}

/** Settings that know all four scales, those in `roles` set up. */
function withRoles(
  roles: readonly (readonly [string, ScaleRole])[],
  drinkScale?: unknown,
): ISettings {
  const settings: ISettings = Object.assign(new Settings(), {
    scale_id: roles[0]?.[0] ?? '',
    scale_type: TYPES[roles[0]?.[0]] ?? null,
    scale_setups: roles.map(([id, role]) => ({ id, role })),
    known_bluetooth_devices: Object.keys(TYPES).map((id) => known(id)),
    bluetooth_command_delay: 50,
    bluetooth_scale_acaia_connection_mode: 'V2',
    acaia_heartbeat_command_delay: 1000,
    bluetooth_scale_stay_connected: true,
  });
  if (drinkScale !== undefined) {
    settings.drink_scale = drinkScale as ISettings['drink_scale'];
  }
  return settings;
}

/** Each way with its scale: "borrowed …:01". */
function ways(settings: ISettings): string[] {
  return drinkScaleWays(settings).map(({ way, id }) => `${way} ${id}`);
}

describe('drink-scale-rules', () => {
  describe('drinkScaleWays', () => {
    it('has none without a scale, and no brew takes a second one then', () => {
      const settings = withRoles([], { id: FELICITA });

      expect(ways(settings)).toEqual([]);
      expect(takesDrinkScale(settings)).toBeFalse();
    });

    it('has none with one scale, which a second one could join', () => {
      const settings = withRoles([[BOOKOO, 'all']]);

      expect(ways(settings)).toEqual([]);
      expect(takesDrinkScale(settings)).toBeTrue();
    });

    it('has none with the one scale of a version that knew no roles', () => {
      const settings = Object.assign(new Settings(), {
        scale_id: BOOKOO,
        scale_type: ScaleType.BOKOOSCALE,
        scale_setups: undefined,
        known_bluetooth_devices: undefined,
      });

      expect(ways(settings)).toEqual([]);
      expect(takesDrinkScale(settings)).toBeTrue();
    });

    for (const [setUp, roles, borrowed] of [
      [
        'espresso and filter',
        [
          [LUNAR, 'espresso'],
          [BOOKOO, 'filter'],
        ],
        LUNAR,
      ],
      [
        'everything and espresso',
        [
          [BOOKOO, 'all'],
          [LUNAR, 'espresso'],
        ],
        LUNAR,
      ],
      [
        'everything and filter',
        [
          [LUNAR, 'all'],
          [BOOKOO, 'filter'],
        ],
        LUNAR,
      ],
    ] as const) {
      it(`borrows the scale that does not weigh filter with ${setUp}`, () => {
        expect(ways(withRoles(roles))).toEqual([`borrowed ${borrowed}`]);
      });
    }

    it('gives the borrowed scale its own values and its type', () => {
      const settings = withRoles([
        [BOOKOO, 'all'],
        [LUNAR, 'espresso'],
      ]);
      settings.scale_setups[1].command_delay = 300;
      settings.scale_setups[1].acaia_mode = 'V3';

      expect(drinkScaleWays(settings)).toEqual([
        {
          way: 'borrowed',
          id: LUNAR,
          type: ScaleType.LUNAR,
          values: {
            stayConnected: true,
            commandDelay: 300,
            acaiaMode: 'V3',
            acaiaHeartbeat: 1000,
          },
        },
      ]);
    });

    it('has both ways with an own third scale, the borrowed one first', () => {
      const settings = withRoles(
        [
          [LUNAR, 'espresso'],
          [BOOKOO, 'filter'],
        ],
        { id: FELICITA },
      );

      expect(ways(settings)).toEqual([`borrowed ${LUNAR}`, `own ${FELICITA}`]);
    });

    it('has only the own one beside a single scale, with its values and else the general ones', () => {
      const settings = withRoles([[BOOKOO, 'all']], {
        id: FELICITA.toLowerCase(),
        command_delay: 100,
      });

      expect(drinkScaleWays(settings)).toEqual([
        {
          way: 'own',
          id: FELICITA.toLowerCase(),
          type: ScaleType.FELICITA,
          values: {
            stayConnected: true,
            commandDelay: 100,
            acaiaMode: 'V2',
            acaiaHeartbeat: 1000,
          },
        },
      ]);
    });

    it('has one way where the own one is the scale for espresso, with the values of that role', () => {
      const settings = withRoles(
        [
          [LUNAR, 'espresso'],
          [BOOKOO, 'filter'],
        ],
        { id: LUNAR, command_delay: 100 },
      );
      settings.scale_setups[0].command_delay = 300;

      expect(ways(settings)).toEqual([`own ${LUNAR}`]);
      expect(drinkScaleWays(settings)[0].values.commandDelay).toBe(300);
    });

    it('leaves the own one out where it weighs filter itself, the other can be borrowed', () => {
      const settings = withRoles(
        [
          [LUNAR, 'espresso'],
          [BOOKOO, 'filter'],
        ],
        { id: BOOKOO },
      );

      expect(ways(settings)).toEqual([`borrowed ${LUNAR}`]);
    });

    it('has none where the scale for filter has two weights, the entry stays', () => {
      const settings = withRoles(
        [
          [LUNAR, 'espresso'],
          [TIMEMORE, 'filter'],
        ],
        { id: FELICITA },
      );

      expect(ways(settings)).toEqual([]);
      expect(takesDrinkScale(settings)).toBeFalse();
      expect(settings.drink_scale).toEqual({ id: FELICITA });
    });

    it('borrows a scale with two weights like any other', () => {
      expect(
        ways(
          withRoles([
            [TIMEMORE, 'espresso'],
            [BOOKOO, 'filter'],
          ]),
        ),
      ).toEqual([`borrowed ${TIMEMORE}`]);
    });

    it('does without the own one while a change of roles has it weigh filter', () => {
      const settings = withRoles(
        [
          [LUNAR, 'espresso'],
          [BOOKOO, 'filter'],
        ],
        { id: LUNAR },
      );

      applyPatch(settings, rolePatch(settings, LUNAR, 'filter'));
      expect(ways(settings)).toEqual([`borrowed ${BOOKOO}`]);

      applyPatch(settings, rolePatch(settings, LUNAR, 'espresso'));
      expect(ways(settings)).toEqual([`own ${LUNAR}`]);
    });

    it('does not count an entry that is broken or names no known scale', () => {
      for (const entry of [
        null,
        'scale',
        [],
        {},
        { id: '' },
        { id: 7 },
        { id: 'unknown' },
      ]) {
        expect(ways(withRoles([[BOOKOO, 'all']], entry)))
          .withContext(JSON.stringify(entry))
          .toEqual([]);
      }
    });

    it('takes the general value for one of the entry that cannot be used', () => {
      const settings = withRoles([[BOOKOO, 'all']], {
        id: FELICITA,
        command_delay: 'soon',
        acaia_mode: null,
        acaia_heartbeat: -1,
      });

      expect(drinkScaleWays(settings)[0].values).toEqual({
        stayConnected: true,
        commandDelay: 50,
        acaiaMode: 'V2',
        acaiaHeartbeat: 1000,
      });
    });

    it('changes nothing in the settings', () => {
      const settings = withRoles(
        [
          [LUNAR, 'espresso'],
          [BOOKOO, 'filter'],
        ],
        { id: FELICITA },
      );
      const before = JSON.stringify(settings);

      expect(drinkScaleWays(settings).length).toBe(2);

      expect(JSON.stringify(settings)).toBe(before);
    });
  });

  describe('drinkScalePatch', () => {
    /** The entry stored once `id` was chosen; 'refused' where it cannot be. */
    function chosen(settings: ISettings, id: string | undefined): unknown {
      const patch = drinkScalePatch(settings, id);
      if (!patch) {
        return 'refused';
      }
      applyPatch(settings, patch);
      return settings.drink_scale === undefined
        ? undefined
        : JSON.parse(JSON.stringify(settings.drink_scale));
    }

    it('stores a known scale with the command delay of its brand', () => {
      expect(chosen(withRoles([[BOOKOO, 'all']]), FELICITA)).toEqual({
        id: FELICITA,
        command_delay: 100,
      });
    });

    it('takes no value of the scale before over', () => {
      const settings = withRoles([[BOOKOO, 'all']], {
        id: FELICITA,
        command_delay: 100,
        acaia_mode: 'V3',
        acaia_heartbeat: 500,
      });

      expect(chosen(settings, LUNAR)).toEqual({ id: LUNAR });
    });

    it('keeps the values of the scale chosen again', () => {
      const entry = { id: FELICITA, command_delay: 250 };

      expect(
        chosen(withRoles([[BOOKOO, 'all']], { ...entry }), FELICITA),
      ).toEqual(entry);
    });

    it('removes the entry for "none"', () => {
      const settings = withRoles([[BOOKOO, 'all']], { id: FELICITA });

      expect(chosen(settings, undefined)).toBeUndefined();
    });

    it('refuses the scale for filter and one that is not known', () => {
      const settings = withRoles([
        [LUNAR, 'espresso'],
        [BOOKOO, 'filter'],
      ]);

      expect(chosen(settings, BOOKOO.toLowerCase())).toBe('refused');
      expect(chosen(settings, 'unknown')).toBe('refused');
      expect(chosen(settings, LUNAR)).toEqual({ id: LUNAR });
    });
  });

  describe('withDeviceDrinkScale', () => {
    const backup = (entry: unknown, ...devices: IKnownBluetoothDevice[]) => ({
      known_bluetooth_devices: devices,
      ...(entry === undefined ? {} : { drink_scale: entry }),
    });

    it('leaves a backup alone where neither side has one', () => {
      const imported = backup(undefined, known(LUNAR));

      expect(
        withDeviceDrinkScale(imported, withRoles([[BOOKOO, 'all']]), 'android'),
      ).toBe(imported);
      expect(withDeviceDrinkScale(null, {}, 'android')).toBeNull();
    });

    it('keeps the one of this phone', () => {
      const entry = { id: FELICITA, command_delay: 100 };
      const phone = withRoles([[BOOKOO, 'all']], entry);

      for (const other of [undefined, { id: LUNAR }]) {
        const result = withDeviceDrinkScale(
          backup(other, known(LUNAR), known(FELICITA)),
          phone,
          'android',
        );
        expect(result.drink_scale).toEqual(entry);
      }
    });

    it('takes the one of the backup where this phone has none that counts', () => {
      for (const own of [undefined, 'broken', { id: 'forgotten' }]) {
        const result = withDeviceDrinkScale(
          backup({ id: LUNAR, command_delay: 200 }, known(LUNAR)),
          withRoles([[BOOKOO, 'all']], own),
          'android',
        );
        expect(result.drink_scale)
          .withContext(JSON.stringify(own))
          .toEqual({ id: LUNAR, command_delay: 200 });
      }
    });

    it('leaves one out that is broken, not known or of another platform', () => {
      const phone = withRoles([[BOOKOO, 'all']]);
      for (const imported of [
        backup('broken', known(LUNAR)),
        backup({ id: 'unknown' }, known(LUNAR)),
        backup({ id: LUNAR }, known(LUNAR, { platform: 'ios' })),
        backup(
          { id: LUNAR },
          known(LUNAR, { kind: BluetoothTypes.PRESSURE, type: '' }),
        ),
      ]) {
        const result = withDeviceDrinkScale(imported, phone, 'android');

        expect('drink_scale' in result)
          .withContext(JSON.stringify(imported))
          .toBeFalse();
      }
    });
  });
});
