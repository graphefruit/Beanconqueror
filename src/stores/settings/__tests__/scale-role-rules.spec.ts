import { BluetoothTypes, ScaleType } from '../../../classes/devices';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IKnownBluetoothDevice } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { IScaleSetup } from '../../../interfaces/settings/iScaleSetup';
import { styleOf } from '../../preparations/preparation-type-rules';
import {
  acaiaControls,
  addedScalePatch,
  afterForget,
  assignRole,
  brandCommandDelay,
  brewScaleStyle,
  differentRoles,
  globalScaleValueShown,
  globalValuesPatch,
  hasAcaiaValues,
  readSetups,
  replacedScalePatch,
  roleOfSetup,
  rolePatch,
  scaleFor,
  scaleForBeanWeighing,
  scaleIdToStore,
  scaleJoinsRecording,
  scaleOnStart,
  scaleSearchNow,
  ScaleSetupSettings,
  scaleTitle,
  scaleTypeOf,
  scaleValuesPatch,
  setupValues,
  swapPartner,
  withDeviceScaleSetups,
  withoutScaleSetup,
} from '../scale-role-rules';

const NOW = 1_800_000_000;
const E = 'AA:BB:CC:DD:EE:0E';
const F = 'AA:BB:CC:DD:EE:0F';
const G = 'AA:BB:CC:DD:EE:01';

function known(id: string, lastConnected = NOW): IKnownBluetoothDevice {
  return {
    kind: BluetoothTypes.SCALE,
    type: ScaleType.LUNAR,
    id,
    name: 'Scale ' + id.slice(-2),
    label: '',
    last_connected: lastConnected,
    platform: 'android',
  };
}

function settingsWith(fields: Partial<ScaleSetupSettings>): ScaleSetupSettings {
  return {
    scale_id: '',
    scale_type: null,
    known_bluetooth_devices: [known(E), known(F), known(G, NOW - 100)],
    bluetooth_scale_stay_connected: false,
    bluetooth_command_delay: 50,
    bluetooth_scale_acaia_connection_mode: 'V2',
    acaia_heartbeat_command_delay: 1000,
    ...fields,
  };
}

const ESPRESSO_SETUP: IScaleSetup = { id: E, role: 'espresso' };
const FILTER_SETUP: IScaleSetup = { id: F, role: 'filter' };
const ALL_E: IScaleSetup = { id: E, role: 'all' };

describe('scale-role-rules', () => {
  describe('scaleFor', () => {
    const two = [ALL_E, FILTER_SETUP];

    it('takes the scale of the role of the style before the one for everything', () => {
      expect(
        scaleFor(
          styleOf({
            type: PREPARATION_TYPES.V60,
            style_type: PREPARATION_STYLE_TYPE.POUR_OVER,
          }),
          two,
        )?.id,
      ).toBe(F);
      for (const style of [
        PREPARATION_STYLE_TYPE.FULL_IMMERSION,
        PREPARATION_STYLE_TYPE.PERCOLATION,
      ]) {
        expect(
          scaleFor(
            styleOf({ type: PREPARATION_TYPES.V60, style_type: style }),
            two,
          )?.id,
        ).toBe(F);
      }
    });

    it('takes the scale for everything when no scale has the role', () => {
      expect(
        scaleFor(
          styleOf({
            type: PREPARATION_TYPES.PORTAFILTER,
            style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
          }),
          two,
        )?.id,
      ).toBe(E);
    });

    it('takes the preset style of the type when the method has none', () => {
      expect(
        scaleFor(styleOf({ type: PREPARATION_TYPES.PORTAFILTER }), [
          ALL_E,
          { id: F, role: 'espresso' },
        ])?.id,
      ).toBe(F);
      expect(
        scaleFor(styleOf({ type: PREPARATION_TYPES.V60 }), [
          ESPRESSO_SETUP,
          FILTER_SETUP,
        ])?.id,
      ).toBe(F);
    });

    it('finds nothing without a scale or without a method and a scale for everything', () => {
      expect(scaleFor(PREPARATION_STYLE_TYPE.POUR_OVER, [])).toBeUndefined();
      expect(
        scaleFor(undefined, [ESPRESSO_SETUP, FILTER_SETUP]),
      ).toBeUndefined();
      expect(scaleFor(undefined, two)?.id).toBe(E);
    });
  });

  describe('roleOfSetup', () => {
    it('names the role of a scale set up, none for another', () => {
      expect(roleOfSetup([ALL_E, FILTER_SETUP], F.toLowerCase())).toBe(
        'filter',
      );
      expect(roleOfSetup([ALL_E], G)).toBeUndefined();
    });
  });

  describe('differentRoles', () => {
    it('is true only for two scales', () => {
      expect(differentRoles([ALL_E])).toBeFalse();
      expect(differentRoles([ALL_E, FILTER_SETUP])).toBeTrue();
      expect(differentRoles([])).toBeFalse();
    });
  });

  describe('assignRole', () => {
    it('swaps the roles when the other scale holds the chosen one', () => {
      expect(assignRole([ALL_E, FILTER_SETUP], E, 'filter')).toEqual([
        { id: E, role: 'filter' },
        { id: F, role: 'all' },
      ]);
      expect(swapPartner([ALL_E, FILTER_SETUP], E, 'filter')?.id).toBe(F);
    });

    it('changes only the own role when no scale holds the chosen one', () => {
      expect(assignRole([ALL_E, FILTER_SETUP], E, 'espresso')).toEqual([
        { id: E, role: 'espresso' },
        FILTER_SETUP,
      ]);
      expect(swapPartner([ALL_E, FILTER_SETUP], E, 'espresso')).toBeUndefined();
    });

    it('keeps the list when the role stays', () => {
      const setups = [ALL_E, FILTER_SETUP];
      expect(assignRole(setups, E, 'all')).toBe(setups);
      expect(swapPartner(setups, E, 'all')).toBeUndefined();
    });

    it('adds a second scale with a free role, never a third or a taken role', () => {
      expect(assignRole([ALL_E], F, 'filter')).toEqual([ALL_E, FILTER_SETUP]);
      expect(assignRole([ALL_E], F, 'all')).toEqual([ALL_E]);
      expect(swapPartner([ALL_E], F, 'all')).toBeUndefined();
      expect(assignRole([ALL_E, FILTER_SETUP], G, 'espresso')).toEqual([
        ALL_E,
        FILTER_SETUP,
      ]);
    });

    it('matches ids in any case', () => {
      expect(
        assignRole([ALL_E, FILTER_SETUP], E.toLowerCase(), 'filter'),
      ).toEqual([
        { id: E, role: 'filter' },
        { id: F, role: 'all' },
      ]);
    });
  });

  describe('afterForget', () => {
    it('makes the scale left over the one for everything', () => {
      expect(afterForget([ESPRESSO_SETUP, FILTER_SETUP], E)).toEqual({
        setups: [{ id: F, role: 'all' }],
        promoted: F,
      });
    });

    it('keeps the role of the scale left over when it already is for everything', () => {
      expect(afterForget([ALL_E, FILTER_SETUP], F)).toEqual({
        setups: [ALL_E],
        promoted: undefined,
      });
    });

    it('leaves the list without a scale that has no setup', () => {
      const setups = [ALL_E];
      expect(afterForget(setups, G)).toEqual({ setups, promoted: undefined });
      expect(afterForget(setups, E)).toEqual({
        setups: [],
        promoted: undefined,
      });
    });
  });

  describe('readSetups', () => {
    it('derives the scale in use as the one for everything in settings without the field', () => {
      expect(readSetups(settingsWith({ scale_id: G }))).toEqual([
        { id: G, role: 'all' },
      ]);
      expect(readSetups(settingsWith({}))).toEqual([]);
    });

    it('derives it also from settings without known devices', () => {
      expect(
        readSetups(
          settingsWith({ scale_id: G, known_bluetooth_devices: undefined }),
        ),
      ).toEqual([{ id: G, role: 'all' }]);
    });

    it('keeps two scales with different roles', () => {
      const settings = settingsWith({
        scale_id: E,
        scale_setups: [ALL_E, FILTER_SETUP],
      });
      expect(readSetups(settings)).toEqual([ALL_E, FILTER_SETUP]);
    });

    it('leaves out scales that are no longer known and broken entries', () => {
      const settings = settingsWith({
        scale_id: E,
        known_bluetooth_devices: [known(E)],
        scale_setups: [
          ALL_E,
          FILTER_SETUP,
          { id: '', role: 'filter' },
          { id: G, role: 'unknown' } as unknown as IScaleSetup,
          null as unknown as IScaleSetup,
        ],
      });
      expect(readSetups(settings)).toEqual([ALL_E]);
    });

    it('makes a single scale left over the one for everything', () => {
      const settings = settingsWith({
        scale_id: F,
        known_bluetooth_devices: [known(F)],
        scale_setups: [ESPRESSO_SETUP, FILTER_SETUP],
      });
      expect(readSetups(settings)).toEqual([{ id: F, role: 'all' }]);
    });

    it('gives a scale an older version switched to the role of the scale it replaced', () => {
      // Written: scale_id E (the scale for everything); an older version switched to G.
      const settings = settingsWith({
        scale_id: G,
        scale_setups: [{ ...ALL_E, command_delay: 300 }, FILTER_SETUP],
      });
      expect(readSetups(settings)).toEqual([
        { id: G, role: 'all' },
        FILTER_SETUP,
      ]);
    });

    it('replaces the most recently connected scale when none is for everything', () => {
      const settings = settingsWith({
        scale_id: G,
        known_bluetooth_devices: [
          known(E, NOW - 50),
          known(F, NOW - 10),
          known(G),
        ],
        scale_setups: [ESPRESSO_SETUP, FILTER_SETUP],
      });
      expect(readSetups(settings)).toEqual([
        ESPRESSO_SETUP,
        { id: G, role: 'filter' },
      ]);
    });

    it('makes a scale an older version switched to the one for everything when no setup is left', () => {
      const settings = settingsWith({
        scale_id: G,
        known_bluetooth_devices: [known(G)],
        scale_setups: [ESPRESSO_SETUP],
      });
      expect(readSetups(settings)).toEqual([{ id: G, role: 'all' }]);
    });

    it('leaves out the scale an older version disconnected, the other one is for everything', () => {
      // An older version only empties the scale in use, which was the one for everything.
      expect(
        readSetups(
          settingsWith({ scale_id: '', scale_setups: [ALL_E, FILTER_SETUP] }),
        ),
      ).toEqual([{ id: F, role: 'all' }]);
      // Without one for everything it was the one connected last.
      expect(
        readSetups(
          settingsWith({
            scale_id: '',
            known_bluetooth_devices: [known(E, NOW - 10), known(F)],
            scale_setups: [ESPRESSO_SETUP, FILTER_SETUP],
          }),
        ),
      ).toEqual([{ id: E, role: 'all' }]);
      expect(
        readSetups(settingsWith({ scale_id: '', scale_setups: [ALL_E] })),
      ).toEqual([]);
    });

    it('leaves out no other scale when the one disconnected was also forgotten', () => {
      const settings = settingsWith({
        scale_id: '',
        known_bluetooth_devices: [known(F)],
        scale_setups: [ALL_E, FILTER_SETUP],
      });
      expect(readSetups(settings)).toEqual([{ id: F, role: 'all' }]);
    });

    it('settles a role held twice for the scale in use, then the most recently connected', () => {
      const settings = settingsWith({
        scale_id: F,
        known_bluetooth_devices: [
          known(E, NOW),
          known(F, NOW - 500),
          known(G, NOW - 10),
        ],
        scale_setups: [
          ESPRESSO_SETUP,
          { id: F, role: 'espresso' },
          { id: G, role: 'espresso' },
        ],
      });
      expect(readSetups(settings)).toEqual([{ id: F, role: 'all' }]);

      const otherInUse = settingsWith({
        scale_id: G,
        known_bluetooth_devices: [
          known(E, NOW - 500),
          known(F, NOW),
          known(G, NOW - 900),
        ],
        scale_setups: [
          ESPRESSO_SETUP,
          { id: F, role: 'espresso' },
          { id: G, role: 'all' },
        ],
      });
      expect(readSetups(otherInUse)).toEqual([
        { id: F, role: 'espresso' },
        { id: G, role: 'all' },
      ]);
    });

    it('keeps at most two scales, the scale in use among them', () => {
      const settings = settingsWith({
        scale_id: G,
        known_bluetooth_devices: [
          known(E, NOW),
          known(F, NOW - 10),
          known(G, NOW - 900),
        ],
        scale_setups: [
          ALL_E,
          { id: F, role: 'espresso' },
          { id: G, role: 'filter' },
        ],
      });
      expect(readSetups(settings)).toEqual([ALL_E, { id: G, role: 'filter' }]);
    });

    it('keeps the first entry of an id given twice', () => {
      const settings = settingsWith({
        scale_id: E,
        scale_setups: [
          ALL_E,
          { id: E.toLowerCase(), role: 'filter' },
          FILTER_SETUP,
        ],
      });
      expect(readSetups(settings)).toEqual([ALL_E, FILTER_SETUP]);
    });

    it('keeps the values of a scale that a missing value reads globally', () => {
      const settings = settingsWith({
        scale_id: E,
        scale_setups: [
          {
            ...ALL_E,
            stay_connected: true,
            command_delay: 'x',
          } as unknown as IScaleSetup,
          {
            ...FILTER_SETUP,
            command_delay: 300,
            acaia_mode: 'V1',
            acaia_heartbeat: 500,
          },
        ],
      });
      expect(readSetups(settings)).toEqual([
        { ...ALL_E, stay_connected: true },
        {
          ...FILTER_SETUP,
          command_delay: 300,
          acaia_mode: 'V1',
          acaia_heartbeat: 500,
        },
      ]);
    });
  });

  describe('setupValues', () => {
    it('reads the values of the scale, else the global ones', () => {
      const settings = settingsWith({
        scale_id: E,
        bluetooth_scale_stay_connected: true,
        scale_setups: [
          ALL_E,
          {
            ...FILTER_SETUP,
            stay_connected: false,
            command_delay: 300,
            acaia_mode: 'V1',
            acaia_heartbeat: 500,
          },
        ],
      });
      expect(setupValues(settings, E)).toEqual({
        stayConnected: true,
        commandDelay: 50,
        acaiaMode: 'V2',
        acaiaHeartbeat: 1000,
      });
      expect(setupValues(settings, F.toLowerCase())).toEqual({
        stayConnected: false,
        commandDelay: 300,
        acaiaMode: 'V1',
        acaiaHeartbeat: 500,
      });
      expect(setupValues(settings, '')).toEqual(setupValues(settings, E));
    });

    it('reads the global values for the scale for everything, also when its entry holds own ones', () => {
      const settings = settingsWith({
        scale_id: F,
        bluetooth_scale_stay_connected: true,
        bluetooth_command_delay: 120,
        scale_setups: [
          { ...ESPRESSO_SETUP, command_delay: 300 },
          // Left from a scale that became the one for everything in an older version.
          { id: F, role: 'filter', stay_connected: false, command_delay: 300 },
        ],
        known_bluetooth_devices: [known(F)],
      });
      expect(setupValues(settings, F)).toEqual({
        stayConnected: true,
        commandDelay: 120,
        acaiaMode: 'V2',
        acaiaHeartbeat: 1000,
      });
    });
  });

  describe('which scale', () => {
    it('stores the scale for everything, else the one last used, else the first', () => {
      expect(scaleIdToStore([FILTER_SETUP, ALL_E], F)).toBe(E);
      expect(scaleIdToStore([ESPRESSO_SETUP, FILTER_SETUP], F)).toBe(F);
      expect(scaleIdToStore([ESPRESSO_SETUP, FILTER_SETUP], G)).toBe(E);
      expect(scaleIdToStore([], G)).toBe('');
    });

    it('connects the scale for everything on start, else the one last used', () => {
      expect(scaleOnStart([FILTER_SETUP, ALL_E], F)?.id).toBe(E);
      expect(scaleOnStart([ESPRESSO_SETUP, FILTER_SETUP], F)?.id).toBe(F);
      expect(scaleOnStart([ESPRESSO_SETUP, FILTER_SETUP], '')?.id).toBe(E);
      expect(scaleOnStart([], '')).toBeUndefined();
    });

    it('weighs beans on the connected scale, else the one for everything, else the one last used', () => {
      expect(scaleForBeanWeighing([ALL_E, FILTER_SETUP], F, E)?.id).toBe(F);
      expect(scaleForBeanWeighing([ALL_E, FILTER_SETUP], '', F)?.id).toBe(E);
      expect(
        scaleForBeanWeighing([ESPRESSO_SETUP, FILTER_SETUP], '', F)?.id,
      ).toBe(F);
      expect(
        scaleForBeanWeighing([ESPRESSO_SETUP, FILTER_SETUP], '', '')?.id,
      ).toBe(E);
      expect(scaleForBeanWeighing([], '', '')).toBeUndefined();
    });
  });

  describe('scaleJoinsRecording', () => {
    it('takes any scale before the recording starts', () => {
      expect(scaleJoinsRecording(undefined, E, true)).toBeTrue();
    });

    it('keeps the scale the recording began with, also after it reconnected', () => {
      expect(scaleJoinsRecording(E, E.toLowerCase(), true)).toBeTrue();
      expect(scaleJoinsRecording(E, F, true)).toBeFalse();
    });

    it('leaves a recording that began without a scale without one', () => {
      expect(scaleJoinsRecording(null, E, true)).toBeFalse();
    });

    it('changes nothing with one scale', () => {
      expect(scaleJoinsRecording(null, E, false)).toBeTrue();
      expect(scaleJoinsRecording(E, F, false)).toBeTrue();
    });
  });

  describe('scaleTitle and scaleTypeOf', () => {
    it('names a scale by its label or name, the scale in use not yet listed by its type, else by its id', () => {
      const settings = settingsWith({
        scale_id: G,
        scale_type: ScaleType.DECENT,
        known_bluetooth_devices: [{ ...known(E), label: 'Kitchen' }, known(F)],
      });
      expect(scaleTitle(settings, E.toLowerCase())).toBe('Kitchen');
      expect(scaleTitle(settings, F)).toBe('Scale 0F');
      // As on the device page before: an older scale in use, not yet among the known devices.
      expect(scaleTitle(settings, G)).toBe('DECENT');
      expect(scaleTitle(settings, 'other')).toBe('other');
      expect(scaleTypeOf(settings, F)).toBe(ScaleType.LUNAR);
      expect(scaleTypeOf(settings, G)).toBe(ScaleType.DECENT);
      expect(scaleTypeOf(settings, 'other')).toBeNull();
    });

    it('names the connected scale as it calls itself while the settings have no name for it', () => {
      const settings = settingsWith({
        scale_id: G,
        scale_type: ScaleType.DECENT,
        known_bluetooth_devices: [
          { ...known(E), label: 'Kitchen' },
          { ...known(F), name: '' },
        ],
      });
      const connected = (id: string) => ({
        device_id: id.toLowerCase(),
        device_name: 'Bench 7',
      });
      expect(scaleTitle(settings, 'other', connected('other'))).toBe('Bench 7');
      expect(scaleTitle(settings, G, connected(G))).toBe('Bench 7');
      expect(scaleTitle(settings, F, connected(F))).toBe('Bench 7');
      expect(scaleTitle(settings, E, connected(E))).toBe('Kitchen');
      // Another scale is connected, or none.
      expect(scaleTitle(settings, F, connected(G))).toBe('LUNAR');
      expect(scaleTitle(settings, G, null)).toBe('DECENT');
    });
  });

  describe('patches', () => {
    it('knows the command delay of a brand', () => {
      expect(brandCommandDelay(ScaleType.DIFLUIDMICROBALANCE)).toBe(300);
      expect(brandCommandDelay(ScaleType.DIFLUIDMICROBALANCETI)).toBe(300);
      expect(brandCommandDelay(ScaleType.FELICITA)).toBe(100);
      expect(brandCommandDelay(ScaleType.LUNAR)).toBeUndefined();
    });

    it('gives the new scale of "Switch device" the role of the old one', () => {
      const settings = settingsWith({
        scale_id: E,
        scale_setups: [ALL_E, FILTER_SETUP],
      });
      expect(replacedScalePatch(settings, F, G, ScaleType.FELICITA)).toEqual({
        scale_setups: [ALL_E, { id: G, role: 'filter', command_delay: 100 }],
        scale_id: E,
        scale_type: ScaleType.LUNAR,
      });
      // The scale for everything also writes the global delay and becomes the scale in use.
      expect(
        replacedScalePatch(settings, E, G, ScaleType.DIFLUIDMICROBALANCE),
      ).toEqual({
        scale_setups: [{ id: G, role: 'all' }, FILTER_SETUP],
        scale_id: G,
        scale_type: ScaleType.DIFLUIDMICROBALANCE,
        bluetooth_command_delay: 300,
      });
    });

    it('stores "Switch device" as before without roles or for a scale without one', () => {
      expect(
        replacedScalePatch(
          settingsWith({ scale_id: E }),
          E,
          G,
          ScaleType.LUNAR,
        ),
      ).toBeUndefined();
      expect(
        replacedScalePatch(
          settingsWith({ scale_id: E, scale_setups: [ALL_E] }),
          F,
          G,
          ScaleType.LUNAR,
        ),
      ).toBeUndefined();
    });

    it('adds a second scale with its role, the first one stays in use', () => {
      const settings = settingsWith({
        scale_id: E,
        scale_type: ScaleType.LUNAR,
      });
      expect(
        addedScalePatch(settings, F, 'espresso', ScaleType.DIFLUIDMICROBALANCE),
      ).toEqual({
        scale_setups: [ALL_E, { id: F, role: 'espresso', command_delay: 300 }],
        scale_id: E,
        scale_type: ScaleType.LUNAR,
      });
      expect(
        addedScalePatch(settings, F, 'all', ScaleType.LUNAR),
      ).toBeUndefined();
    });

    it('stores a swap of roles with the scale in use following', () => {
      const settings = settingsWith({
        scale_id: E,
        scale_setups: [ALL_E, FILTER_SETUP],
      });
      expect(rolePatch(settings, E, 'filter')).toEqual({
        scale_setups: [
          {
            id: E,
            role: 'filter',
            stay_connected: false,
            command_delay: 50,
            acaia_mode: 'V2',
            acaia_heartbeat: 1000,
          },
          { id: F, role: 'all' },
        ],
        scale_id: F,
        scale_type: ScaleType.LUNAR,
      });
    });

    it('keeps the values of each scale when they swap the role for everything', () => {
      const settings = settingsWith({
        scale_id: E,
        bluetooth_scale_stay_connected: true,
        bluetooth_command_delay: 120,
        scale_setups: [
          ALL_E,
          { ...FILTER_SETUP, command_delay: 300, acaia_heartbeat: 500 },
        ],
      });
      const patch = rolePatch(settings, F, 'all');
      // The scale for everything has its values globally, the other one in its entry.
      expect(patch).toEqual({
        scale_setups: [
          {
            id: E,
            role: 'filter',
            stay_connected: true,
            command_delay: 120,
            acaia_mode: 'V2',
            acaia_heartbeat: 1000,
          },
          { id: F, role: 'all' },
        ],
        scale_id: F,
        scale_type: ScaleType.LUNAR,
        bluetooth_command_delay: 300,
        acaia_heartbeat_command_delay: 500,
      });
      const after = { ...settings, ...patch } as ScaleSetupSettings;
      expect(setupValues(after, F)).toEqual({
        stayConnected: true,
        commandDelay: 300,
        acaiaMode: 'V2',
        acaiaHeartbeat: 500,
      });
      expect(setupValues(after, E)).toEqual(setupValues(settings, E));
      // A value set for the new scale for everything leaves the other one alone.
      const changed = {
        ...after,
        ...scaleValuesPatch(after, F, { command_delay: 400 }),
      } as ScaleSetupSettings;
      expect(setupValues(changed, E).commandDelay).toBe(120);
      expect(setupValues(changed, F).commandDelay).toBe(400);
    });

    it('restores the global values a swap replaced, so that each scale has its own again', () => {
      const settings = settingsWith({
        scale_id: E,
        bluetooth_scale_stay_connected: true,
        bluetooth_command_delay: 120,
        scale_setups: [
          ALL_E,
          {
            ...FILTER_SETUP,
            stay_connected: false,
            command_delay: 300,
            acaia_mode: 'V1',
            acaia_heartbeat: 500,
          },
        ],
      });
      const swapped = { ...settings, ...rolePatch(settings, F, 'all') };
      expect(swapped.bluetooth_scale_acaia_connection_mode).toBe('V1');

      const undone = {
        ...swapped,
        ...globalValuesPatch(settings),
        scale_setups: settings.scale_setups,
      };
      for (const id of [E, F]) {
        expect(setupValues(undone, id))
          .withContext(id)
          .toEqual(setupValues(settings, id));
      }
    });

    it('stores the values of a scale in its entry, those of the scale for everything globally', () => {
      const settings = settingsWith({
        scale_id: E,
        scale_setups: [ALL_E, FILTER_SETUP],
      });
      expect(scaleValuesPatch(settings, F, { command_delay: 200 })).toEqual({
        scale_setups: [ALL_E, { ...FILTER_SETUP, command_delay: 200 }],
      });
      expect(scaleValuesPatch(settings, E, { stay_connected: true })).toEqual({
        bluetooth_scale_stay_connected: true,
      });
      // One scale: only the global settings, as before.
      expect(
        scaleValuesPatch(settingsWith({ scale_id: E }), E, {
          acaia_mode: 'V1',
          acaia_heartbeat: 500,
        }),
      ).toEqual({
        bluetooth_scale_acaia_connection_mode: 'V1',
        acaia_heartbeat_command_delay: 500,
      });
    });
  });

  describe('withoutScaleSetup', () => {
    it('is the patch after a scale was forgotten, with the scale in use following', () => {
      const settings = settingsWith({
        scale_id: E,
        scale_type: ScaleType.LUNAR,
        scale_setups: [ALL_E, FILTER_SETUP],
      });
      expect(withoutScaleSetup(settings, E)).toEqual({
        patch: {
          scale_setups: [{ id: F, role: 'all' }],
          scale_id: F,
          scale_type: ScaleType.LUNAR,
        },
        promoted: F,
      });
    });

    it('makes the own values of the scale left over the global ones', () => {
      const settings = settingsWith({
        scale_id: E,
        scale_type: ScaleType.LUNAR,
        scale_setups: [
          ALL_E,
          { ...FILTER_SETUP, stay_connected: true, acaia_mode: 'V1' },
        ],
      });
      expect(withoutScaleSetup(settings, E).patch).toEqual({
        scale_setups: [{ id: F, role: 'all' }],
        scale_id: F,
        scale_type: ScaleType.LUNAR,
        bluetooth_scale_stay_connected: true,
        bluetooth_scale_acaia_connection_mode: 'V1',
      });
    });

    it('writes nothing for a scale without a setup in settings without the field', () => {
      expect(withoutScaleSetup(settingsWith({ scale_id: G }), E)).toEqual({
        patch: {},
        promoted: undefined,
      });
    });

    it('empties the scale in use with the last setup', () => {
      const settings = settingsWith({
        scale_id: E,
        scale_setups: [ALL_E],
      });
      expect(withoutScaleSetup(settings, E)).toEqual({
        patch: { scale_setups: [], scale_id: '', scale_type: null },
        promoted: undefined,
      });
    });
  });

  describe('withDeviceScaleSetups', () => {
    function merge(imported: unknown, device: unknown) {
      return withDeviceScaleSetups(imported, device, 'android') as Record<
        string,
        unknown
      >;
    }
    function phone(fields: Record<string, unknown>) {
      return { known_bluetooth_devices: [known(E), known(F)], ...fields };
    }

    it('changes nothing when neither phone nor backup has setups', () => {
      const imported = { scale_id: G, known_bluetooth_devices: [known(G)] };
      expect(
        withDeviceScaleSetups(imported, phone({ scale_id: E }), 'android'),
      ).toBe(imported);
    });

    it('keeps the roles of the phone, those of the backup only for free roles, and the scale in use follows', () => {
      // Phone: E espresso, F filter; backup: G espresso (same role) and E for everything.
      const imported = {
        scale_id: G,
        scale_type: ScaleType.DECENT,
        known_bluetooth_devices: [known(E), known(F), known(G)],
        scale_setups: [
          { id: G, role: 'espresso' },
          { id: E, role: 'all' },
        ],
      };
      const result = merge(
        imported,
        phone({
          scale_id: E,
          scale_type: ScaleType.LUNAR,
          scale_setups: [ESPRESSO_SETUP, FILTER_SETUP],
        }),
      );
      expect(result.scale_setups).toEqual([ESPRESSO_SETUP, FILTER_SETUP]);
      expect(result.scale_id).toBe(E);
      expect(result.scale_type).toBe(ScaleType.LUNAR);
    });

    it('settles a role held by the phone and by the backup with the same ids for the phone', () => {
      // Phone: E espresso, G for everything; backup: F espresso, E filter.
      const imported = {
        scale_id: F,
        known_bluetooth_devices: [known(E), known(F), known(G)],
        scale_setups: [
          { id: F, role: 'espresso' },
          { id: E, role: 'filter' },
        ],
      };
      const result = merge(
        imported,
        phone({
          scale_id: G,
          known_bluetooth_devices: [known(E), known(G)],
          scale_setups: [ESPRESSO_SETUP, { id: G, role: 'all' }],
        }),
      );
      expect(result.scale_setups).toEqual([
        ESPRESSO_SETUP,
        { id: G, role: 'all' },
      ]);
      expect(result.scale_id).toBe(G);
    });

    it('takes the setups of the backup for its known scales when the phone has none', () => {
      const imported = {
        scale_id: E,
        known_bluetooth_devices: [known(E), known(F)],
        scale_setups: [ALL_E, FILTER_SETUP, { id: 'gone', role: 'espresso' }],
      };
      const result = merge(imported, { scale_id: '' });
      expect(result.scale_setups).toEqual([ALL_E, FILTER_SETUP]);
      expect(result.scale_id).toBe(E);
    });

    it('keeps the setups of the phone after the import of an older backup', () => {
      const imported = {
        scale_id: G,
        scale_type: ScaleType.DECENT,
        known_bluetooth_devices: [known(E), known(F), known(G)],
      };
      const result = merge(
        imported,
        phone({
          scale_id: F,
          scale_type: ScaleType.LUNAR,
          scale_setups: [ESPRESSO_SETUP, FILTER_SETUP],
        }),
      );
      expect(result.scale_setups).toEqual([ESPRESSO_SETUP, FILTER_SETUP]);
      expect(result.scale_id).toBe(F);
      expect(result.scale_type).toBe(ScaleType.LUNAR);
    });

    it('takes no role of a scale of another platform, as it never connects here', () => {
      // An Android phone imports the backup of an iPhone.
      const iphoneScale = {
        ...known(G),
        id: 'F2A1B0C9-0000-4000-8000-00000000000A',
        platform: 'ios' as const,
      };
      const imported = {
        scale_id: iphoneScale.id,
        known_bluetooth_devices: [iphoneScale, known(F)],
        scale_setups: [{ id: iphoneScale.id, role: 'espresso' }, FILTER_SETUP],
      };
      const result = merge(
        imported,
        phone({ scale_id: E, scale_setups: [ALL_E] }),
      );

      // The scale of an Android phone in the backup still comes.
      expect(result.scale_setups).toEqual([ALL_E, FILTER_SETUP]);
      expect(result.scale_id).toBe(E);
    });

    it('leaves settings that are no object alone', () => {
      expect(withDeviceScaleSetups(null, phone({}), 'android')).toBeNull();
    });
  });

  describe('brewScaleStyle', () => {
    const pourOver = PREPARATION_STYLE_TYPE.POUR_OVER;
    const open = { baristamode: false, isEdit: false, recording: false };

    it('is the style of the method, espresso in the barista mode', () => {
      expect(brewScaleStyle(pourOver, open)).toBe(pourOver);
      expect(brewScaleStyle(pourOver, { ...open, baristamode: true })).toBe(
        PREPARATION_STYLE_TYPE.ESPRESSO,
      );
    });

    it('looks for no scale without a method, while editing or during a recording', () => {
      expect(brewScaleStyle(undefined, open)).toBeUndefined();
      expect(
        brewScaleStyle(pourOver, { ...open, isEdit: true }),
      ).toBeUndefined();
      expect(
        brewScaleStyle(pourOver, { ...open, recording: true }),
      ).toBeUndefined();
    });
  });

  describe('scaleSearchNow', () => {
    it('is connected while the scale looked for is the connected one', () => {
      expect(
        scaleSearchNow({ id: E, state: 'searching' }, E.toLowerCase()),
      ).toEqual({
        id: E,
        state: 'connected',
      });
    });

    it('looks again for a scale that dropped, and keeps the end of a search', () => {
      expect(scaleSearchNow({ id: E, state: 'connected' }, '')).toEqual({
        id: E,
        state: 'searching',
      });
      expect(scaleSearchNow({ id: E, state: 'not-found' }, F)).toEqual({
        id: E,
        state: 'not-found',
      });
      expect(scaleSearchNow(undefined, E)).toBeUndefined();
    });
  });

  describe('hasAcaiaValues', () => {
    it('is true for an Acaia scale and for a scale of unknown type', () => {
      expect(hasAcaiaValues(ScaleType.LUNAR, 'PEARLS1A2B')).toBeTrue();
      expect(hasAcaiaValues(null, 'PEARLS1A2B')).toBeTrue();
      expect(hasAcaiaValues(ScaleType.BOKOOSCALE, 'BOOKOO_SC')).toBeFalse();
    });

    it('is false for one that always uses the open protocol, but not without a name that tells so', () => {
      expect(hasAcaiaValues(ScaleType.LUNAR, 'ACAIAS-P1A2B')).toBeFalse();
      expect(hasAcaiaValues(null, 'UMBRA-1A2B')).toBeFalse();
      expect(hasAcaiaValues(ScaleType.LUNAR, '')).toBeTrue();
    });
  });

  describe('acaiaControls', () => {
    const shown = (type: ScaleType, name: string, mode: string) =>
      acaiaControls(
        settingsWith({
          scale_id: E,
          scale_type: type,
          known_bluetooth_devices: [{ ...known(E), type, name }],
          bluetooth_scale_acaia_connection_mode: mode,
        }),
        E,
      );

    it('has the mode of an Acaia, and its heartbeat only in an older mode', () => {
      expect(shown(ScaleType.LUNAR, 'LUNAR-1', 'V3')).toEqual({
        mode: true,
        heartbeat: false,
      });
      expect(shown(ScaleType.LUNAR, 'LUNAR-1', 'V1')).toEqual({
        mode: true,
        heartbeat: true,
      });
    });

    it('has neither for a scale that has no such values', () => {
      for (const [type, name] of [
        [ScaleType.BOKOOSCALE, 'BOOKOO_SC'],
        [ScaleType.LUNAR, 'UMBRA-1A2B'],
      ] as const) {
        expect(shown(type, name, 'V1'))
          .withContext(name)
          .toEqual({ mode: false, heartbeat: false });
      }
    });

    it('has both while no scale is set up, whatever the last one was', () => {
      expect(
        acaiaControls(
          settingsWith({
            scale_id: '',
            scale_type: ScaleType.BOKOOSCALE,
            known_bluetooth_devices: [],
            bluetooth_scale_acaia_connection_mode: 'V2',
          }),
          '',
        ),
      ).toEqual({ mode: true, heartbeat: true });
    });
  });

  describe('globalScaleValueShown', () => {
    const bookoo = (id: string): IKnownBluetoothDevice => ({
      ...known(id),
      type: ScaleType.BOKOOSCALE,
    });

    it('shows every global value while no scale is set up', () => {
      const none = settingsWith({ known_bluetooth_devices: [] });
      expect(globalScaleValueShown(none, false)).toBeTrue();
      expect(globalScaleValueShown(none, true)).toBeTrue();
    });

    it('shows those of Acaia only when the scale for everything is an Acaia', () => {
      const acaia = settingsWith({ scale_id: E });
      expect(globalScaleValueShown(acaia, true)).toBeTrue();

      const other = settingsWith({
        scale_id: E,
        known_bluetooth_devices: [bookoo(E)],
      });
      expect(globalScaleValueShown(other, false)).toBeTrue();
      expect(globalScaleValueShown(other, true)).toBeFalse();
    });

    it('shows none of Acaia for a scale that always uses the open protocol, told by its name', () => {
      const named = (name: string) =>
        settingsWith({
          scale_id: E,
          known_bluetooth_devices: [{ ...known(E), name, label: 'Kitchen' }],
        });

      expect(globalScaleValueShown(named('ACAIAS-P1A2B'), true)).toBeFalse();
      expect(globalScaleValueShown(named('ACAIAS-P1A2B'), false)).toBeTrue();
      expect(globalScaleValueShown(named('PEARLS1A2B'), true)).toBeTrue();
      expect(globalScaleValueShown(named(''), true)).toBeTrue();
    });

    it('shows none while two scales have roles of their own', () => {
      const two = settingsWith({
        scale_id: E,
        scale_setups: [ESPRESSO_SETUP, FILTER_SETUP],
      });
      expect(globalScaleValueShown(two, false)).toBeFalse();
      expect(globalScaleValueShown(two, true)).toBeFalse();
    });
  });

  describe('older version', () => {
    it('keeps the setups when it loads and saves the settings', () => {
      const stored = JSON.parse(
        JSON.stringify({
          ...new Settings(),
          scale_id: E,
          scale_setups: [ALL_E, FILTER_SETUP],
        }),
      );
      // Settings.initializeByObject starts with Object.assign, as in 8.x.
      const older = Object.assign(new Settings(), stored);
      const saved = JSON.parse(JSON.stringify(older));
      expect(saved.scale_setups).toEqual([ALL_E, FILTER_SETUP]);

      const current = new Settings();
      current.initializeByObject(saved);
      expect(current.scale_setups).toEqual([ALL_E, FILTER_SETUP]);
    });
  });
});
