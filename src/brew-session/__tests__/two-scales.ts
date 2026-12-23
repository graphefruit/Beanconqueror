import { BluetoothTypes, ScaleType } from '../../classes/devices/types';
import type { IKnownBluetoothDevice } from '../../interfaces/settings/iKnownBluetoothDevice';
import type { ISettings } from '../../interfaces/settings/iSettings';

/**
 * The settings of an app with one scale for espresso and one for all other
 * brews, each named by its id. `commandDelays`: milliseconds a scale has of
 * its own for each command.
 */
export function twoScales(
  { espresso, filter }: { espresso: string; filter: string },
  {
    type = ScaleType.DECENT,
    commandDelays = {},
  }: {
    type?: ScaleType;
    commandDelays?: Readonly<Record<string, number>>;
  } = {},
): Partial<ISettings> {
  const setup = (id: string, role: 'espresso' | 'filter') => ({
    id,
    role,
    ...(id in commandDelays ? { command_delay: commandDelays[id] } : {}),
  });
  const known = (id: string): IKnownBluetoothDevice => ({
    id,
    name: id,
    label: '',
    kind: BluetoothTypes.SCALE,
    type,
    last_connected: 0,
    platform: 'android',
  });
  return {
    scale_setups: [setup(espresso, 'espresso'), setup(filter, 'filter')],
    known_bluetooth_devices: [known(espresso), known(filter)],
  };
}
