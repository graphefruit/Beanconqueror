import { Preparation } from '../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../classes/preparationDevice';
import { GaggimateDevice } from '../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggiuinoDevice } from '../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { MeticulousDevice } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import { Move2Device } from '../../classes/preparationDevice/move2/move2Device';
import { PreparationDevice } from '../../classes/preparationDevice/preparationDevice';
import { SanremoYOUDevice } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaDevice } from '../../classes/preparationDevice/xenia/xeniaDevice';
import { driverDouble } from '../../test-utils/driver-double';
import { HeldMachine } from '../held-machine';

const { XENIA, METICULOUS, SANREMO_YOU, MOVE2, GAGGIUINO, GAGGIMATE } =
  PreparationDeviceType;

/** What happens to a machine from the search for it to its end, whatever it is asked. */
describe('A held machine', () => {
  /** What was told and done, in its order, with whether the brew has the machine then. */
  let log: string[];
  let held: HeldMachine;
  /** The connection that another screen has open, where one does. */
  let shared: SanremoYOUDevice | undefined;
  /** How often that was asked for. */
  let shares: number;
  /** One with that kind of machine. */
  const methodWith = (type: PreparationDeviceType) => {
    const method = new Preparation();
    method.connectedPreparationDevice.type = type;
    return method;
  };

  const note = (what: string) =>
    log.push(`${what}, ${held.driver() ? 'held' : 'not held'}`);
  const leaves = (what: string) => () => {
    note(what);
  };
  const DRIVERS: Readonly<Record<string, () => PreparationDevice>> = {
    [XENIA]: () => driverDouble(XeniaDevice, {}),
    [METICULOUS]: () =>
      driverDouble(MeticulousDevice, {
        disconnectSocket: leaves('its socket is closed'),
      }),
    [SANREMO_YOU]: () => driverDouble(SanremoYOUDevice, {}),
    [MOVE2]: () =>
      driverDouble(Move2Device, { destroy: leaves('it is disconnected') }),
    [GAGGIUINO]: () => driverDouble(GaggiuinoDevice, {}),
    [GAGGIMATE]: () => driverDouble(GaggimateDevice, {}),
  };
  const look = (type: PreparationDeviceType, driver = DRIVERS[type]()) =>
    held.look({ method: methodWith(type), driver });
  const lookAgain = (type: PreparationDeviceType, driver = DRIVERS[type]()) =>
    held.lookAgain({ method: methodWith(type), driver });

  beforeEach(() => {
    log = [];
    shared = undefined;
    shares = 0;
    held = new HeldMachine({
      places: () => new Map(),
      sanremo: () => ({
        hold: (device) => {
          shares++;
          return {
            device: shared ?? device,
            release: leaves('it is given back to the other screens'),
          };
        },
      }),
    });
    held.moments$.subscribe((moment) =>
      note(moment.kind === 'comes' ? `comes ${moment.type}` : moment.kind),
    );
  });

  for (const [type, letGo] of [
    [XENIA, []],
    [METICULOUS, ['its socket is closed, held']],
    [SANREMO_YOU, ['it is given back to the other screens, held']],
    [MOVE2, ['it is disconnected, held']],
    [GAGGIUINO, []],
    [GAGGIMATE, []],
  ] as const) {
    it(`is told of before it is there, and let go after that was told: ${type}`, () => {
      const driver = DRIVERS[type]();
      const search = look(type, driver);
      expect(log).toEqual([]);
      expect(held.driver()).toBeUndefined();

      search.take();
      expect(held.driver()).toBe(driver);
      expect(search.isGivenBack).toBeFalse();

      held.giveBack();
      expect(log).toEqual([`comes ${type}, not held`, 'goes, held', ...letGo]);
      expect(held.driver()).toBeUndefined();
      expect(search.isGivenBack).toBeTrue();
    });
  }

  describe('says how its search went', () => {
    it('only once that is over with all that belongs to it', () => {
      expect(held.connected()).toBeFalse();
      const search = look(XENIA);
      expect(held.connected()).toBeUndefined();
      search.take();
      expect(held.connected()).toBeUndefined();

      search.settle();
      expect(held.connected()).toBeTrue();
    });

    it('also where it was in vain', () => {
      look(XENIA).settle();

      expect(held.connected()).toBeFalse();
      expect(held.driver()).toBeUndefined();
    });

    it('for the machine that is held now alone', () => {
      const before = look(XENIA);
      look(MOVE2);
      before.settle();

      expect(held.connected()).toBeUndefined();
    });
  });

  it('is looked for until that is over, also where the brew has it meanwhile', () => {
    expect(held.isLookedFor()).toBeFalse();
    const first = look(XENIA);
    first.take();
    expect(held.isLookedFor()).toBeTrue();
    first.settle();
    expect(held.isLookedFor()).toBeFalse();

    const driver = DRIVERS[XENIA]();
    const again = lookAgain(XENIA, driver);
    expect(held.isLookedFor()).toBeTrue();
    again.settle(false);
    expect(held.isLookedFor()).toBeFalse();
    expect(held.connected()).toBeFalse();
    // A brew that starts now asks it, and tells when that did not get through.
    expect(held.driver()).toBe(driver);
  });

  describe('that is a Move 2, whose driver tells of each connection and each loss', () => {
    let connects: () => void;
    let fails: () => void;
    let breaks: () => void;
    let reach: boolean[];
    let driver: PreparationDevice;

    beforeEach(() => {
      driver = driverDouble(Move2Device, {
        connect: (
          connected: () => void,
          failed: () => void,
          _again: undefined,
          lost: () => void,
        ) => {
          connects = connected;
          fails = failed;
          breaks = lost;
          return Promise.resolve();
        },
        destroy: leaves('it is disconnected'),
      });
      reach = [];
      held.reach$.subscribe((isThere) => reach.push(isThere));
    });

    it('has answered with the first connection, and is lost and back with those after it', async () => {
      const search = look(MOVE2, driver);
      const found = search.find();
      connects();
      expect(await found).toBeTrue();
      search.take();
      search.settle();
      expect(reach).toEqual([]);

      breaks();
      expect(held.connected()).toBeFalse();
      expect(held.driver()).toBe(driver);
      connects();
      expect(held.connected()).toBeTrue();
      expect(reach).toEqual([false, true]);
    });

    it('is looked for no more after a search in vain', async () => {
      const search = look(MOVE2, driver);
      const found = search.find();
      fails();
      expect(await found).toBeFalse();

      search.giveUp();
      expect(log).toEqual(['it is disconnected, not held']);
    });

    it('is looked for on by its driver where the brew has that already, after "Connect again"', async () => {
      const search = lookAgain(MOVE2, driver);
      const found = search.find();
      fails();
      expect(await found).toBeFalse();
      search.giveUp();
      search.settle(false);
      expect(log).toEqual([]);
      expect(held.connected()).toBeFalse();

      connects();
      expect(held.connected()).toBeTrue();
      expect(reach).toEqual([true]);
    });

    it('is neither lost nor back for a brew that has let it go', async () => {
      const search = look(MOVE2, driver);
      const found = search.find();
      connects();
      await found;
      search.take();
      search.settle();
      held.giveBack();

      breaks();
      connects();
      expect(reach).toEqual([]);
    });

    it('is not looked for any more where it was let go before the search began', async () => {
      const find = spyOn(driver as Move2Device, 'connect');
      const search = look(MOVE2, driver);
      held.giveBack();

      expect(await search.find()).toBeFalse();
      expect(find).not.toHaveBeenCalled();
    });

    it('is not disconnected once more where it was let go before the search was over', () => {
      const search = look(MOVE2, driver);
      held.giveBack();
      log = [];

      search.giveUp();
      expect(log).toEqual([]);
    });
  });

  it('is let go as well where it has never answered', () => {
    look(MOVE2);
    held.giveBack();

    expect(log).toEqual(['goes, not held', 'it is disconnected, not held']);
  });

  it('is let go once, however often that is asked for', () => {
    look(MOVE2).take();
    held.giveBack();
    held.giveBack();

    expect(log.filter((line) => line.startsWith('goes'))).toHaveSize(1);
    expect(log).toHaveSize(3);
  });

  it('is held by nobody any more once that has ended, whatever is still asked for then', () => {
    look(METICULOUS).take();
    held.dispose();
    expect(log.slice(1)).toEqual(['goes, held', 'its socket is closed, held']);

    log = [];
    expect(look(SANREMO_YOU)).toBeUndefined();
    expect(lookAgain(MOVE2)).toBeUndefined();
    expect(held.driver()).toBeUndefined();
    expect(shares).toBe(0);
    held.dispose();
    expect(log).toEqual([]);
  });

  it('is looked for by nobody after "Connect again" in vain either where it would not tell that it is back', async () => {
    const search = lookAgain(
      METICULOUS,
      driverDouble(MeticulousDevice, {
        connectToSocket: () => Promise.resolve(false),
        disconnectSocket: leaves('its socket is closed'),
      }),
    );
    expect(await search.find()).toBeFalse();

    search.giveUp();
    expect(log).toEqual(['its socket is closed, held']);
  });

  it('makes way for the next one, and an answer that comes after that is none of it', () => {
    const before = look(METICULOUS);
    const driver = DRIVERS[XENIA]();
    const now = look(XENIA, driver);

    expect(before.isGivenBack).toBeTrue();
    expect(now.isGivenBack).toBeFalse();
    expect(log).toEqual(['goes, not held', 'its socket is closed, not held']);

    now.take();
    expect(held.driver()).toBe(driver);
  });

  it('is there from the first moment on where it is looked for again, without being told of', () => {
    look(MOVE2).take();
    log = [];

    const driver = DRIVERS[MOVE2]();
    const search = lookAgain(MOVE2, driver);

    expect(held.driver()).toBe(driver);
    expect(held.connected()).toBeFalse();
    expect(search.isGivenBack).toBeFalse();
    search.take();
    expect(log).toEqual(['goes, held', 'it is disconnected, held']);
  });

  it('is asked by the brew no more once its search has failed, and still let go in the end', () => {
    const search = look(MOVE2);
    search.take();
    search.drop();
    expect(held.driver()).toBeUndefined();

    log = [];
    held.giveBack();
    expect(log).toEqual(['goes, not held', 'it is disconnected, not held']);
  });

  it('is the connection of another screen where that has one open, with the method of the brew', () => {
    shared = driverDouble(SanremoYOUDevice, {});

    const method = methodWith(SANREMO_YOU);
    held.look({ method, driver: DRIVERS[SANREMO_YOU]() }).take();

    expect(held.driver()).toBe(shared);
    expect(shared.getPreparation()).toBe(method);
  });
});
