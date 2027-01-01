import { ISettings } from '../../interfaces/settings/iSettings';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { DeepReadonly } from '../core/read-only';
import { scaleTypeOf } from '../settings/scale-role-rules';

/** A second scale was tried and is not kept: leaves it and connects the first one again. */
export async function leaveTriedScale(
  bluetooth: CoffeeBluetoothDevicesService,
  settings: DeepReadonly<ISettings>,
  id: string,
): Promise<void> {
  bluetooth.endScaleTrial();
  await bluetooth.leaveScale(id);
  const first = settings.scale_id;
  if (first) {
    void bluetooth.connectScale(
      first,
      scaleTypeOf(settings, first) ?? settings.scale_type,
    );
  }
}
