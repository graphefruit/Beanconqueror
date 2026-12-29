import { signal } from '@angular/core';

import { Subject } from 'rxjs';

import type { Preparation } from '../../classes/preparation/preparation';
import {
  makePreparationDevice,
  PreparationDeviceType,
} from '../../classes/preparationDevice';
import { MeticulousDevice } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import { Move2Device } from '../../classes/preparationDevice/move2/move2Device';
import type { PreparationDevice } from '../../classes/preparationDevice/preparationDevice';
import { sanremoProgramNamed } from '../../classes/preparationDevice/sanremo/sanremo-programs';
import { SanremoYOUDevice } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { sanremoBrewLag } from '../../stores/preparations/machine-rules';
import type {
  ChosenAtMachine,
  MachineAtHand,
  MachineConnection,
  MachineMoment,
} from '../brew-session';

/**
 * The machine of a stored method with the driver of the app, connected without the form that does
 * it there: as much of that as a played brew needs.
 */
export class MachineAtMethod implements MachineAtHand {
  private readonly found = signal<MachineConnection | undefined>(undefined);
  private readonly moments = new Subject<MachineMoment>();
  public readonly connection = this.found.asReadonly();
  public readonly moments$ = this.moments.asObservable();
  /** What a new brew has chosen at it. */
  public readonly choice: ChosenAtMachine | undefined;
  private readonly type: PreparationDeviceType;
  private driver: PreparationDevice | undefined;

  /** `isSeries`: the shots of the barista mode are started at it, each with the weight of its program. */
  constructor(
    private readonly method: Preparation,
    params: object,
    private readonly isSeries: boolean,
  ) {
    const { customParams, type } = method.connectedPreparationDevice;
    this.type = type;
    if (type !== PreparationDeviceType.NONE) {
      this.found.set(this.connectionWith(undefined, undefined));
      this.choice = {
        type,
        params: isSeries
          ? {
              ...customParams,
              selectedMode: SanremoYOUMode.LISTENING_AND_CONTROLLING,
            }
          : params,
      } as ChosenAtMachine;
    }
  }

  /** Looks for it, as the form does once it has filled itself in. */
  public async connect(): Promise<void> {
    if (!this.choice) {
      return;
    }
    this.driver = makePreparationDevice(this.type, undefined, this.method);
    const isThere = await this.answers(this.driver);
    if (isThere) {
      this.moments.next({ kind: 'comes', type: this.type });
    }
    this.found.set(
      this.connectionWith(isThere ? this.driver : undefined, isThere),
    );
    if (isThere && this.isSeries) {
      this.moments.next({ kind: 'ready' });
    }
  }

  /** The brew was left: nobody uses the connection any more. */
  public giveBack(): void {
    const { driver } = this;
    if (
      driver instanceof MeticulousDevice ||
      driver instanceof SanremoYOUDevice
    ) {
      driver.disconnectSocket();
    } else if (driver instanceof Move2Device) {
      driver.destroy();
    }
  }

  private answers(driver: PreparationDevice): Promise<boolean> {
    if (driver instanceof MeticulousDevice) {
      return driver.connectToSocket();
    }
    if (!(driver instanceof Move2Device)) {
      return driver.deviceConnected().catch(() => false);
    }
    // Its driver goes on looking for one that was lost, and tells it as the first time.
    return new Promise((resolve) => {
      const isBack = () => {
        this.isInReach(true);
        resolve(true);
      };
      const isLost = () => this.isInReach(false);
      void driver.connect(isBack, () => resolve(false), undefined, isLost);
    });
  }

  private isInReach(connected: boolean): void {
    if (this.found().driver) {
      this.found.set(this.connectionWith(this.driver, connected));
    }
  }

  private connectionWith(
    driver: PreparationDevice | undefined,
    connected: boolean | undefined,
  ): MachineConnection {
    const { customParams } = this.method.connectedPreparationDevice;
    return {
      type: this.type,
      driver,
      connected,
      lag: (program) =>
        this.isSeries
          ? (driver as SanremoYOUDevice).getResidualLagTimeByProgram(
              sanremoProgramNamed(program).number,
            )
          : sanremoBrewLag(customParams ?? {}, program),
    };
  }
}
