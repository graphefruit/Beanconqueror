import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { Settings } from '../../../settings/settings';
import { BluetoothTypes, ScaleType } from '../../types';
import { acaiaValuesFor } from '../acaia';

/** Each Acaia scale connects with its own mode and heartbeat; a missing one is the global setting. */
describe('acaiaValuesFor', () => {
  const E = 'AA:BB:CC:DD:EE:0E';
  const F = 'AA:BB:CC:DD:EE:0F';
  const UNKNOWN = 'AA:BB:CC:DD:EE:01';

  it('takes the values of the scale, else the global ones, and the name it is known by', () => {
    const settings = Object.assign(new Settings(), {
      scale_id: E,
      bluetooth_scale_acaia_connection_mode: 'V2',
      acaia_heartbeat_command_delay: 1000,
      known_bluetooth_devices: [E, F].map((id) => ({
        kind: BluetoothTypes.SCALE,
        type: ScaleType.LUNAR,
        id,
        name: id === E ? '' : 'PEARLS1A2B',
        label: 'Kitchen',
        last_connected: 0,
        platform: '' as const,
      })),
      scale_setups: [
        { id: E, role: 'all' },
        { id: F, role: 'espresso', acaia_mode: 'V1', acaia_heartbeat: 500 },
      ],
    });
    spyOn(UISettingsStorage, 'getInstance').and.returnValue({
      getSettings: () => settings,
    } as unknown as UISettingsStorage);

    expect(acaiaValuesFor(F.toLowerCase())).toEqual({
      heartbeat: 500,
      mode: 'V1',
      name: 'PEARLS1A2B',
    });
    for (const id of [E, UNKNOWN]) {
      expect(acaiaValuesFor(id)).toEqual({
        heartbeat: 1000,
        mode: 'V2',
        name: '',
      });
    }
  });

  it('keeps the defaults while the settings cannot be read', () => {
    spyOn(UISettingsStorage, 'getInstance').and.throwError('not ready');

    expect(acaiaValuesFor(E)).toEqual({
      heartbeat: 1000,
      mode: 'V3',
      name: '',
    });
  });
});
