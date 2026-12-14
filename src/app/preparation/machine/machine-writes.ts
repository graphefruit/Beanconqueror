import { inject, Injectable } from '@angular/core';

import { storedOrReported } from '../../../classes/storedOrReported';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { IConnectedPreparationDevice } from '../../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  disconnectedConnection,
  forgottenConnection,
  StopEntry,
  StopValues,
  withStop,
} from '../../../stores/preparations/machine-rules';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { revertedConnection } from '../../../stores/preparations/preparation-device-rules';

type Method = DeepReadonly<IPreparation>;
/** Gets a copy of the stored device. */
type DeviceChange = (
  device: IConnectedPreparationDevice,
) => IConnectedPreparationDevice;
interface UndoMessage {
  key: string;
  params: Record<string, string>;
}

/**
 * Stores what the machine page changes: each setting at once, as on every
 * settings page, and a reset or disconnect with Undo. Each change applies to
 * the device as stored when its turn comes, so a setting the machine reports
 * while the user changes another one does not take that back. A failed write
 * is reported once and changes nothing.
 */
@Injectable({ providedIn: 'root' })
export class MachineWrites {
  private readonly commands = inject(PreparationCommands);
  private readonly alert = inject(UIAlert);
  private readonly toast = inject(UIToast);

  /**
   * Stores the connection `change` makes of the stored one; resolves
   * whether it did.
   */
  public async connection(
    preparation: Method,
    change: DeviceChange,
  ): Promise<boolean> {
    return (await this.write(preparation, change)) !== undefined;
  }

  /** Stores one setting of the machine, e.g. a switch. */
  public param(
    preparation: Method,
    param: string,
    value: unknown,
  ): Promise<boolean> {
    return this.connection(preparation, (device) => ({
      ...device,
      customParams: {
        ...(device.customParams as Record<string, unknown>),
        [param]: value,
      },
    }));
  }

  /**
   * Stores what the sheet of a program changed; nothing when nothing did.
   * With `undo` (a reset), offers to take it back once stored.
   */
  public async stop(
    preparation: Method,
    stop: StopEntry,
    values: StopValues,
    undo?: UndoMessage,
  ): Promise<void> {
    const setAt = Math.floor(Date.now() / 1000);
    if (
      !withStop(preparation.connectedPreparationDevice, stop, values, setAt)
    ) {
      return;
    }
    const revert = await this.write(
      preparation,
      (device) => withStop(device, stop, values, setAt) ?? device,
    );
    if (revert && undo) {
      await this.offerUndo(preparation, revert, undo);
    }
  }

  /**
   * The method stops using its machine; when forgotten, its address or
   * Bluetooth device go too. The lag stays either way. Resolves whether it
   * was stored; Undo is offered after it.
   */
  public async disconnect(
    preparation: Method,
    forget: boolean,
    message: UndoMessage,
  ): Promise<boolean> {
    const revert = await this.write(
      preparation,
      forget ? forgottenConnection : disconnectedConnection,
    );
    if (!revert) {
      return false;
    }
    void this.offerUndo(preparation, revert, message);
    return true;
  }

  /** Resolves the change that takes this one back, undefined when not stored. */
  private async write(
    preparation: Method,
    change: DeviceChange,
  ): Promise<DeviceChange | undefined> {
    let revert: DeviceChange | undefined;
    const saved = await storedOrReported(this.alert, () =>
      this.commands.saveConnectedDevice(preparation.config.uuid, (device) => {
        const after = change(device);
        revert = revertedConnection(device, after);
        return after;
      }),
    );
    return saved ? revert : undefined;
  }

  private async offerUndo(
    preparation: Method,
    revert: DeviceChange,
    message: UndoMessage,
  ): Promise<void> {
    const chosen = await this.toast.showUndoToast(message.key, message.params);
    if (chosen && (await this.connection(preparation, revert))) {
      this.toast.announceUndone();
    }
  }
}
