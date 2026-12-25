import type { Preparation } from '../../classes/preparation/preparation';
import type { MeticulousDevice } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import type { Move2Device } from '../../classes/preparationDevice/move2/move2Device';
import type { PreparationDevice } from '../../classes/preparationDevice/preparationDevice';
import type { SanremoYOUDevice } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import type { XeniaDevice } from '../../classes/preparationDevice/xenia/xeniaDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { SanremoMachines } from '../../stores/sanremo/sanremo-machines.service';
import type { MachineNames } from '../brew-session';

/** The machine that a method has, with a driver that nobody has used yet. */
export interface WantedMachine {
  readonly type: PreparationDeviceType;
  readonly driver: PreparationDevice;
  readonly method: Preparation;
}

/** What several parts of the app share of the machines, asked for only where one needs it. */
export interface SharedMachines {
  readonly sanremo: () => Pick<SanremoMachines, 'hold'>;
  /** The places of the Sanremo YOU of this method whose profile the app knows. Read from signals. */
  readonly places: (method: string) => MachineNames;
}

/** Told of a machine whose driver notices it by itself, which that of a Move 2 alone does. */
export interface ReachListener {
  lost(): void;
  back(): void;
}

/** What a brew needs to use a machine, by its kind. */
export interface MachineAccess {
  /** The one to use: another screen can have a connection to the machine already. */
  readonly driver: PreparationDevice;
  /** Resolves whether it answers. */
  readonly find: () => Promise<boolean>;
  /** Asks it for what is chosen there. Rejects where it does not tell that. */
  readonly read?: () => Promise<void>;
  /** What it has told of that by now, see MachineOfMethod. Read from signals, but for what read() asks. */
  readonly names?: () => MachineNames | undefined;
  /** Of one whose driver goes on by itself after a search in vain. */
  readonly stopTrying?: () => void;
  /** Lets go of it, whether it has answered or not. */
  readonly leave?: () => void;
}

/** A driver that is asked over HTTP rejects where nobody is there; what else it says of the answer is for itself. */
const answers = (request: Promise<unknown>): Promise<boolean> =>
  request.then(
    () => true,
    () => false,
  );

/** An empty list is one that did not come: every machine that is asked for one has something. */
const told = (
  names: readonly (readonly [string | number, string])[],
): MachineNames | undefined => (names.length > 0 ? new Map(names) : undefined);

/**
 * Until it is let go, the driver goes on trying by itself, after a first try in vain as well as
 * after a loss. It reports every connection alike: the first answer is that to the search, and
 * with a connection after it the machine is back.
 */
function connect(move2: Move2Device, reach: ReachListener): Promise<boolean> {
  return new Promise((resolve) => {
    let isAnswered = false;
    const answer = (isThere: boolean) => {
      isAnswered = true;
      resolve(isThere);
    };
    void move2.connect(
      () => (isAnswered ? reach.back() : answer(true)),
      () => answer(false),
      // A connection after a loss is told to the first callback as well.
      undefined,
      () => reach.lost(),
    );
  });
}

/** The only place that knows how a machine of each kind is found and let go. */
export function accessTo(
  { type, driver, method }: WantedMachine,
  { sanremo, places }: SharedMachines,
  reach: ReachListener,
): MachineAccess {
  switch (type) {
    case PreparationDeviceType.SANREMO_YOU: {
      // It accepts one socket client: the brew joins one that a screen holds open.
      const { device, release } = sanremo().hold(driver as SanremoYOUDevice);
      device.usePreparation(method);
      let hasPlaces = false;
      return {
        driver: device,
        find: () => answers(device.deviceConnected()),
        names: () => {
          // Its driver forgets the firmware with the end of each connection.
          hasPlaces ||= device.isYoumodDetected();
          return hasPlaces ? places(method.config.uuid) : undefined;
        },
        leave: release,
      };
    }
    case PreparationDeviceType.METICULOUS: {
      const meticulous = driver as MeticulousDevice;
      return {
        driver,
        find: () => meticulous.connectToSocket(),
        read: () => meticulous.loadProfiles(),
        names: () =>
          told(meticulous.getProfiles().map(({ id, name }) => [id, name])),
        leave: () => meticulous.disconnectSocket(),
      };
    }
    case PreparationDeviceType.MOVE2: {
      const move2 = driver as Move2Device;
      return {
        driver,
        find: () => connect(move2, reach),
        stopTrying: () => move2.destroy(),
        leave: () => move2.destroy(),
      };
    }
    case PreparationDeviceType.XENIA: {
      const xenia = driver as XeniaDevice;
      return {
        driver,
        find: () => answers(xenia.deviceConnected()),
        read: async () => xenia.mapScriptsAndSaveTemp(await xenia.getScripts()),
        names: () =>
          told(xenia.scriptList.map(({ INDEX, TITLE }) => [INDEX, TITLE])),
      };
    }
    default:
      return { driver, find: () => answers(driver.deviceConnected()) };
  }
}
