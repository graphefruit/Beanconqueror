import type { Preparation } from '../../classes/preparation/preparation';
import type { MeticulousDevice } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import type { Move2Device } from '../../classes/preparationDevice/move2/move2Device';
import type { PreparationDevice } from '../../classes/preparationDevice/preparationDevice';
import type { SanremoYOUDevice } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import type { XeniaDevice } from '../../classes/preparationDevice/xenia/xeniaDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { SanremoMachines } from '../../stores/sanremo/sanremo-machines.service';
import type { MachineNames } from '../brew-session';

/**
 * A machine in the network answers within a second or two. Where it is off, the phone may go on
 * asking for a minute, and the socket of a Meticulous for 20 s.
 */
const NETWORK_SEARCH_MS = 10_000;
/** The driver tries twice, and scans for the machine before and after each of them. */
const MOVE2_SEARCH_MS = 40_000;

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
  /** With the first connection as well, which the search for it brings. */
  back(): void;
}

/** What a brew needs to use a machine, by its kind. */
export interface MachineAccess {
  /** The one to use: another screen can have a connection to the machine already. */
  readonly driver: PreparationDevice;
  /** Resolves whether it answers. */
  readonly find: () => Promise<boolean>;
  /** Milliseconds after which nobody needs to wait for that any more. */
  readonly longestSearch: number;
  /** Asks it for what is chosen there. Rejects where it does not tell that. */
  readonly read?: () => Promise<void>;
  /** What it has told of that by now, see MachineOfMethod. Read from signals, but for what read() asks. */
  readonly names?: () => MachineNames | undefined;
  /** Of one that answers also where it is switched off. Read from signals. */
  readonly isOff?: () => boolean;
  /** Of one whose driver goes on by itself after a search in vain. */
  readonly stopTrying?: () => void;
  /**
   * That driver tells the ReachListener, so it may go on for a brew that has it already. Any
   * other would find the machine late, and nobody would know that it is connected.
   */
  readonly tellsReach?: boolean;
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
 * after a loss, and reports every connection alike.
 */
const connect = (move2: Move2Device, reach: ReachListener): Promise<boolean> =>
  new Promise((resolve) => {
    void move2.connect(
      () => {
        resolve(true);
        reach.back();
      },
      () => resolve(false),
      // A connection after a loss is told to the first callback as well.
      undefined,
      () => reach.lost(),
    );
  });

/** It accepts one socket client: the brew joins one that a screen holds open. */
function accessToSanremo(
  driver: SanremoYOUDevice,
  method: Preparation,
  { sanremo, places }: SharedMachines,
): MachineAccess {
  const { device, release } = sanremo().hold(driver);
  device.usePreparation(method);
  let hasPlaces = false;
  return {
    driver: device,
    find: () => answers(device.deviceConnected()),
    longestSearch: NETWORK_SEARCH_MS,
    names: () => {
      // Its driver forgets the firmware with the end of each connection.
      hasPlaces ||= device.isYoumodDetected();
      return hasPlaces ? places(method.config.uuid) : undefined;
    },
    isOff: () => device.isTurnedOff(),
    leave: release,
  };
}

const accessToMeticulous = (driver: MeticulousDevice): MachineAccess => ({
  driver,
  find: () => driver.connectToSocket(),
  longestSearch: NETWORK_SEARCH_MS,
  read: () => driver.loadProfiles(),
  names: () => told(driver.getProfiles().map(({ id, name }) => [id, name])),
  stopTrying: () => driver.disconnectSocket(),
  leave: () => driver.disconnectSocket(),
});

const accessToMove2 = (
  driver: Move2Device,
  reach: ReachListener,
): MachineAccess => ({
  driver,
  find: () => connect(driver, reach),
  longestSearch: MOVE2_SEARCH_MS,
  stopTrying: () => driver.destroy(),
  tellsReach: true,
  leave: () => driver.destroy(),
});

const accessToXenia = (driver: XeniaDevice): MachineAccess => ({
  driver,
  find: () => answers(driver.deviceConnected()),
  longestSearch: NETWORK_SEARCH_MS,
  read: async () => driver.mapScriptsAndSaveTemp(await driver.getScripts()),
  names: () =>
    told(driver.scriptList.map(({ INDEX, TITLE }) => [INDEX, TITLE])),
});

/** The only place that knows how a machine of each kind is found and let go. */
export function accessTo(
  { type, driver, method }: WantedMachine,
  shared: SharedMachines,
  reach: ReachListener,
): MachineAccess {
  switch (type) {
    case PreparationDeviceType.SANREMO_YOU:
      return accessToSanremo(driver as SanremoYOUDevice, method, shared);
    case PreparationDeviceType.METICULOUS:
      return accessToMeticulous(driver as MeticulousDevice);
    case PreparationDeviceType.MOVE2:
      return accessToMove2(driver as Move2Device, reach);
    case PreparationDeviceType.XENIA:
      return accessToXenia(driver as XeniaDevice);
    default:
      return {
        driver,
        find: () => answers(driver.deviceConnected()),
        longestSearch: NETWORK_SEARCH_MS,
      };
  }
}
