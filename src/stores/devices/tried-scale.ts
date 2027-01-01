import { ISettings } from '../../interfaces/settings/iSettings';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { DeepReadonly } from '../core/read-only';
import { scaleTypeOf } from '../settings/scale-role-rules';

/**
 * A second scale was tried and is not kept connected: leaves it and connects
 * the one from before again, `before` or else the one stored as in use.
 */
export async function leaveTriedScale(
  bluetooth: CoffeeBluetoothDevicesService,
  settings: DeepReadonly<ISettings>,
  id: string,
  before?: string,
): Promise<void> {
  bluetooth.endScaleTrial();
  await bluetooth.leaveScale(id);
  const first = before || settings.scale_id;
  if (first) {
    void bluetooth.connectScale(
      first,
      scaleTypeOf(settings, first) ?? settings.scale_type,
    );
  }
}
