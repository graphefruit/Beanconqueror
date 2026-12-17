import { BluetoothTypes, ScaleType } from '../../../classes/devices';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { KnownDeviceKind } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { DeepReadonly } from '../../core/read-only';
import {
  activeDeviceLastConnected,
  activeDeviceName,
  DEVICE_RESET_FIELDS,
  deviceConnection,
  deviceReset,
  devicesOverview,
  marksReached,
  undoUnchanged,
} from '../device-rules';

function settings(fields: Partial<ISettings> = {}): DeepReadonly<ISettings> {
  return Object.assign(new Settings(), fields);
}

function method(
  name: string,
  type: PreparationDeviceType,
  finished = false,
  methodType = PREPARATION_TYPES.PORTAFILTER,
): IPreparation {
  return {
    name,
    type: methodType,
    finished,
    config: { uuid: `uuid-${name}`, unix_timestamp: 0 },
    connectedPreparationDevice: {
      type,
      url: '',
      bluetoothId: '',
      bluetoothName: '',
      customParams: {},
    },
  } as IPreparation;
}

const none = (): string => '';

describe('device rules', () => {
  describe('deviceConnection', () => {
    it('is none without a device, saved or connected with one', () => {
      expect(deviceConnection(settings(), BluetoothTypes.SCALE, true)).toBe(
        'none',
      );
      const withScale = settings({ scale_id: 'S1' });
      expect(deviceConnection(withScale, BluetoothTypes.SCALE, false)).toBe(
        'saved',
      );
      expect(deviceConnection(withScale, BluetoothTypes.SCALE, true)).toBe(
        'connected',
      );
    });
  });

  describe('activeDeviceLastConnected', () => {
    const known = {
      kind: BluetoothTypes.SCALE as KnownDeviceKind,
      type: ScaleType.LUNAR,
      id: 'S1',
      name: 'PEARLS-5A1B2C',
      label: '',
      last_connected: 1700000000,
      platform: '' as const,
    };

    it('is 0 without a device in use', () => {
      expect(
        activeDeviceLastConnected(
          settings({ known_bluetooth_devices: [known] }),
          BluetoothTypes.SCALE,
        ),
      ).toBe(0);
    });

    it('is the last connection of the device in use', () => {
      expect(
        activeDeviceLastConnected(
          settings({ scale_id: 'S1', known_bluetooth_devices: [known] }),
          BluetoothTypes.SCALE,
        ),
      ).toBe(1700000000);
    });

    it('is 0 for a device in use the list does not hold', () => {
      expect(
        activeDeviceLastConnected(
          settings({ scale_id: 'S2', known_bluetooth_devices: [known] }),
          BluetoothTypes.SCALE,
        ),
      ).toBe(0);
    });
  });

  describe('activeDeviceName', () => {
    it('is empty without a device', () => {
      expect(activeDeviceName(settings(), BluetoothTypes.SCALE)).toBe('');
    });

    it('takes the label, the name, then the type of the device in use', () => {
      const known = {
        kind: BluetoothTypes.SCALE as KnownDeviceKind,
        type: ScaleType.LUNAR,
        id: 'S1',
        name: 'PEARLS-5A1B2C',
        label: '',
        last_connected: 1,
        platform: '' as const,
      };
      expect(
        activeDeviceName(
          settings({ scale_id: 'S1', known_bluetooth_devices: [known] }),
          BluetoothTypes.SCALE,
        ),
      ).toBe('PEARLS-5A1B2C');
      expect(
        activeDeviceName(
          settings({
            scale_id: 'S1',
            known_bluetooth_devices: [{ ...known, label: 'Kitchen' }],
          }),
          BluetoothTypes.SCALE,
        ),
      ).toBe('Kitchen');
      expect(
        activeDeviceName(
          settings({ scale_id: 'S2', scale_type: ScaleType.DECENT }),
          BluetoothTypes.SCALE,
        ),
      ).toBe(ScaleType.DECENT);
    });
  });

  describe('devicesOverview', () => {
    it('lists the four kinds with their connection', () => {
      const overview = devicesOverview(
        settings({ scale_id: 'S1', pressure_id: 'P1' }),
        [],
        (kind) => (kind === BluetoothTypes.SCALE ? 'S1' : ''),
      );

      expect(
        overview.bluetooth.map((row) => [row.kind, row.connection, row.count]),
      ).toEqual([
        [BluetoothTypes.SCALE, 'connected', 1],
        [BluetoothTypes.PRESSURE, 'saved', 1],
        [BluetoothTypes.TEMPERATURE, 'none', 0],
        [BluetoothTypes.TDS, 'none', 0],
      ]);
    });

    describe('with two scales', () => {
      const scale = (id: string, name: string) => ({
        kind: BluetoothTypes.SCALE as KnownDeviceKind,
        type: ScaleType.LUNAR,
        id,
        name,
        label: '',
        last_connected: 1,
        platform: '' as const,
      });
      const two = settings({
        scale_id: 'S1',
        scale_type: ScaleType.LUNAR,
        scale_setups: [
          { id: 'S1', role: 'all' },
          { id: 'S2', role: 'espresso' },
        ],
        known_bluetooth_devices: [
          scale('S1', 'LUNAR-1'),
          scale('S2', 'LUNAR-2'),
        ],
      });
      const scaleRow = (connectedId: string) =>
        devicesOverview(two, [], (kind) =>
          kind === BluetoothTypes.SCALE ? connectedId : '',
        ).bluetooth[0];

      it('names the connected scale, not the one for everything, and counts both', () => {
        expect(scaleRow('s2')).toEqual({
          kind: BluetoothTypes.SCALE,
          connection: 'connected',
          name: 'LUNAR-2',
          count: 2,
        });
      });

      it('names the scale for everything while none is connected', () => {
        expect(scaleRow('')).toEqual({
          kind: BluetoothTypes.SCALE,
          connection: 'saved',
          name: 'LUNAR-1',
          count: 2,
        });
      });
    });

    it('lists the machines of the methods in use with their picture, the Move 2 as Bluetooth', () => {
      const overview = devicesOverview(
        settings(),
        [
          method('Espresso', PreparationDeviceType.MOVE2),
          method(
            'Sanremo',
            PreparationDeviceType.SANREMO_YOU,
            false,
            PREPARATION_TYPES.SANREMO_YOU,
          ),
          method('V60', PreparationDeviceType.NONE),
          method('Old', PreparationDeviceType.XENIA, true),
        ],
        none,
      );

      expect(overview.machines).toEqual([
        {
          preparationUuid: 'uuid-Espresso',
          preparationName: 'Espresso',
          type: PreparationDeviceType.MOVE2,
          picture: { icon: 'beanconqueror-preparation-portafilter' },
          bluetooth: true,
        },
        {
          preparationUuid: 'uuid-Sanremo',
          preparationName: 'Sanremo',
          type: PreparationDeviceType.SANREMO_YOU,
          picture: {
            icon: 'beanconqueror-preparation-portafilter',
            image:
              'assets/custom-ion-icons/beanconqueror-preparation-sanremo-you.svg',
          },
          bluetooth: false,
        },
      ]);
    });

    it('skips a method stored without a connection', () => {
      const old = {
        ...method('Old', PreparationDeviceType.NONE),
        connectedPreparationDevice: undefined,
      } as unknown as IPreparation;

      expect(devicesOverview(settings(), [old], none).machines).toEqual([]);
    });

    it('counts the known devices of all kinds, the one in use included', () => {
      const overview = devicesOverview(
        settings({
          scale_id: 'S1',
          known_bluetooth_devices: [
            {
              kind: BluetoothTypes.PRESSURE,
              type: 'POPSICLE',
              id: 'P1',
              name: '',
              label: '',
              last_connected: 1,
              platform: '',
            },
          ],
        }),
        [],
        none,
      );

      expect(overview.knownCount).toBe(2);
    });
  });

  describe('deviceReset', () => {
    it('sets the fields of the device to the defaults and keeps the rest', () => {
      const current = settings({
        bluetooth_command_delay: 400,
        bluetooth_scale_tare_on_brew: false,
        scale_id: 'S1',
        bluetooth_log: true,
        bluetooth_scale_maximize_on_start_timer: true,
        bluetooth_ignore_anomaly_values: true,
      });

      const { reset, undo, changed } = deviceReset(
        current,
        BluetoothTypes.SCALE,
      );

      expect(changed).toBe(2);
      expect(reset.bluetooth_command_delay).toBe(50);
      expect(reset.bluetooth_scale_tare_on_brew).toBeTrue();
      expect(undo.bluetooth_command_delay).toBe(400);
      expect(undo.bluetooth_scale_tare_on_brew).toBeFalse();
      for (const kept of [
        'scale_id',
        'bluetooth_log',
        'known_bluetooth_devices',
        'bluetooth_scale_maximize_on_start_timer',
        'bluetooth_ignore_anomaly_values',
        'bluetooth_ignore_negative_values',
      ]) {
        expect(kept in reset)
          .withContext(kept)
          .toBeFalse();
      }
    });

    it('sets the values of each scale back too, its role stays', () => {
      const current = settings({
        scale_id: 'S1',
        scale_setups: [
          { id: 'S1', role: 'all' },
          {
            id: 'S2',
            role: 'espresso',
            command_delay: 300,
            stay_connected: true,
          },
        ],
      });

      const { reset, undo, changed } = deviceReset(
        current,
        BluetoothTypes.SCALE,
      );

      expect(changed).toBe(2);
      expect(reset.scale_setups).toEqual([
        { id: 'S1', role: 'all' },
        { id: 'S2', role: 'espresso' },
      ]);
      expect(undo.scale_setups).toEqual(current.scale_setups as never);
      // Without setups nothing about them is reset.
      expect(
        'scale_setups' in deviceReset(settings(), BluetoothTypes.SCALE).reset,
      ).toBeFalse();
    });

    it('copies nested values, so the patch does not share the settings', () => {
      const current = settings({ graph_pressure: { upper: 12, lower: 1 } });

      const { reset, undo, changed } = deviceReset(
        current,
        BluetoothTypes.PRESSURE,
      );

      expect(changed).toBe(1);
      expect(undo.graph_pressure).toEqual({ upper: 12, lower: 1 });
      expect(undo.graph_pressure).not.toBe(current.graph_pressure);
      expect(reset.graph_pressure).toEqual(new Settings().graph_pressure);
    });

    it('takes back only the values that still have what the reset wrote', () => {
      const { reset, undo } = deviceReset(
        settings({
          bluetooth_command_delay: 400,
          bluetooth_scale_tare_on_brew: false,
        }),
        BluetoothTypes.SCALE,
      );
      // Changed again while "Undo" was offered.
      const now = settings({
        ...(reset as Partial<ISettings>),
        bluetooth_command_delay: 120,
      });

      const back = undoUnchanged(undo, reset, now);

      expect('bluetooth_command_delay' in back).toBeFalse();
      expect(back.bluetooth_scale_tare_on_brew).toBeFalse();
      expect(Object.keys(back).length).toBe(Object.keys(undo).length - 1);
    });

    it('compares nested values by their content', () => {
      const { reset, undo } = deviceReset(
        settings({ graph_pressure: { upper: 12, lower: 1 } }),
        BluetoothTypes.PRESSURE,
      );

      expect(
        undoUnchanged(
          undo,
          reset,
          settings({ ...(reset as Partial<ISettings>) }),
        ).graph_pressure,
      ).toEqual({ upper: 12, lower: 1 });
      expect(
        'graph_pressure' in
          undoUnchanged(
            undo,
            reset,
            settings({
              ...(reset as Partial<ISettings>),
              graph_pressure: { upper: 9, lower: 0 },
            }),
          ),
      ).toBeFalse();
    });

    it('counts nothing when every field has its default', () => {
      for (const kind of Object.keys(DEVICE_RESET_FIELDS)) {
        expect(
          deviceReset(settings(), kind as unknown as KnownDeviceKind).changed,
        ).toBe(0);
      }
    });
  });

  describe('marksReached', () => {
    const marks = [
      { key: 'drip', grams: 0.2 },
      { key: 'start', grams: 1 },
    ];

    it('crosses each mark once on the way up', () => {
      let state = marksReached(0.1, marks, new Set());
      expect(state.crossed).toEqual([]);

      state = marksReached(0.5, marks, state.reached);
      expect(state.crossed.map((mark) => mark.key)).toEqual(['drip']);

      state = marksReached(1.4, marks, state.reached);
      expect(state.crossed.map((mark) => mark.key)).toEqual(['start']);

      state = marksReached(0.9, marks, state.reached);
      expect(state.crossed).toEqual([]);

      state = marksReached(1.1, marks, state.reached);
      expect(state.crossed).toEqual([]);
    });

    it('crosses a mark again after the weight fell below half of it', () => {
      let state = marksReached(1.2, marks, new Set());
      expect(state.crossed.length).toBe(2);

      state = marksReached(0, marks, state.reached);
      expect(state.reached.size).toBe(0);

      state = marksReached(1, marks, state.reached);
      expect(state.crossed.length).toBe(2);
    });
  });
});
