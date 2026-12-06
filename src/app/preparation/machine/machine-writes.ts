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
  withLag,
} from '../../../stores/preparations/machine-rules';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';

type Method = DeepReadonly<IPreparation>;

/**
 * Stores what the machine page changes: each setting at once, as on every
 * settings page, and a reset or disconnect with Undo. A failed write is
 * reported once and changes nothing.
 */
@Injectable({ providedIn: 'root' })
export class MachineWrites {
  private readonly commands = inject(PreparationCommands);
  private readonly alert = inject(UIAlert);
  private readonly toast = inject(UIToast);

  /** Stores `device` as the connection of `preparation`; resolves whether it did. */
  public connection(
    preparation: Method,
    device: DeepReadonly<IConnectedPreparationDevice>,
  ): Promise<boolean> {
    return storedOrReported(this.alert, () =>
      this.commands.saveConnectedDevice({
        ...(preparation as IPreparation),
        connectedPreparationDevice: device,
      }),
    );
  }

  /** Stores one setting of the machine, e.g. a switch. */
  public param(
    preparation: Method,
    param: string,
    value: unknown,
  ): Promise<boolean> {
    const device = preparation.connectedPreparationDevice;
    return this.connection(preparation, {
      ...device,
      customParams: {
        ...(device.customParams as Record<string, unknown>),
        [param]: value,
      },
    });
  }

  /** Stores a lag, to two decimals; a program lag with when it was set. */
  public lag(
    preparation: Method,
    param: string,
    seconds: number,
  ): Promise<boolean> {
    return this.connection(
      preparation,
      withLag(
        preparation.connectedPreparationDevice,
        param,
        seconds,
        Math.floor(Date.now() / 1000),
      ),
    );
  }

  /** Sets a lag back to its start value and offers to take that back. */
  public async resetLag(
    preparation: Method,
    param: string,
    seconds: number,
    message: { key: string; params: Record<string, string> },
  ): Promise<void> {
    const before = preparation.connectedPreparationDevice;
    if (await this.lag(preparation, param, seconds)) {
      await this.offerUndo(preparation, before, message);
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
    message: { key: string; params: Record<string, string> },
  ): Promise<boolean> {
    const before = preparation.connectedPreparationDevice;
    const after = forget
      ? forgottenConnection(before)
      : disconnectedConnection(before);
    if (!(await this.connection(preparation, after))) {
      return false;
    }
    void this.offerUndo(preparation, before, message);
    return true;
  }

  private async offerUndo(
    preparation: Method,
    before: DeepReadonly<IConnectedPreparationDevice>,
    message: { key: string; params: Record<string, string> },
  ): Promise<void> {
    const chosen = await this.toast.showUndoToast(message.key, message.params);
    if (chosen && (await this.connection(preparation, before))) {
      this.toast.announceUndone();
    }
  }
}
