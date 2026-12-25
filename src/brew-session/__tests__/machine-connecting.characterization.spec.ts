import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { BrewSessionDriver } from './brew-session-driver';
import { tapWire } from './fake-network';
import {
  aMeticulous,
  CLOSES_SOCKET,
  LISTS_PROFILES,
  MachineStub,
  MeticulousStub,
  OPENS_SOCKET,
  SanremoStub,
} from './machine-stubs';
import { MOVE2, Move2Stub } from './move2-stub';
import { importedMachineStub } from './silent-machine-stubs';
import { useBrewSession } from './use-brew-session';
import { OVERVIEW, SCRIPTS, XeniaStub } from './xenia-stub';
import { YoumodStub } from './youmod-stub';

const CONNECTS = 'connect';
const DISCONNECTS = 'disconnect';
const IS_LET_GO = [MOVE2.LEAVE_SHOT_TIME, DISCONNECTS];
const RUNTIME = 'GET /api/runtime';
const PLEASE_WAIT = 'PLEASE_WAIT';
/** The devices follow another method this long after it was chosen. */
const FOLLOWS_AFTER_MS = 150;

const text = (type: string, what: string) =>
  `PREPARATION_DEVICE.TYPE_${type}.${what}`;
const notThere = (type: string) =>
  text(type, 'ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED');

interface Kind {
  readonly there: () => MachineStub;
  /** One that does not answer. */
  readonly away: () => MachineStub;
  /** What goes over the wire until it is found, and what as it is let go. */
  readonly finding: readonly string[];
  readonly lettingGo?: readonly string[];
  /** What it is asked in vain, and what its driver logs then. */
  readonly inVain: readonly string[];
  readonly logged?: readonly string[];
  readonly said: string;
  /** What covers the form meanwhile. */
  readonly covers: readonly string[];
}

const sanremo = (stub: typeof SanremoStub, mode: SanremoYOUMode): Kind => ({
  there: () => new stub({ mode, place: 12 }),
  away: () =>
    Object.assign(new stub({ mode, place: 12 }), { unreachable: true }),
  finding: [RUNTIME],
  inVain: [RUNTIME],
  logged: ['SanremoYOUDevice: Error in deviceConnected()'],
  said: notThere('SANREMO_YOU'),
  covers: [PLEASE_WAIT],
});

const imported = (type: 'GAGGIMATE' | 'GAGGIUINO', path: string): Kind => ({
  there: () => importedMachineStub(type),
  away: () => Object.assign(importedMachineStub(type), { unreachable: true }),
  finding: [path],
  inVain: [path],
  logged: ['evice: Error in '],
  said: notThere(type),
  covers: [PLEASE_WAIT],
});

const KINDS: Readonly<Record<string, Kind>> = {
  Xenia: {
    there: () => new XeniaStub(),
    away: () => {
      const machine = new XeniaStub();
      machine.silent.add(OVERVIEW);
      return machine;
    },
    finding: [`GET ${OVERVIEW}`, `GET ${SCRIPTS}`],
    inVain: [`GET ${OVERVIEW}`],
    logged: ['Error in getOverview()', 'Error in deviceConnected()'],
    said: notThere('XENIA'),
    covers: [
      text('XENIA', 'CHECKING_CONNECTION_TO_PORTAFILTER'),
      text('XENIA', 'GRABING_SCRIPTS'),
    ],
  },
  Meticulous: {
    there: () => aMeticulous(),
    away: () =>
      new MeticulousStub({ profiles: { a: 'Profile' }, unreachable: true }),
    finding: [OPENS_SOCKET, LISTS_PROFILES],
    lettingGo: [CLOSES_SOCKET],
    inVain: [OPENS_SOCKET, CLOSES_SOCKET],
    said: notThere('METICULOUS'),
    covers: [],
  },
  'Sanremo YOU': sanremo(SanremoStub, SanremoYOUMode.PROFILE_P1_CONTROLLING),
  'Sanremo YOU with YOUmod': sanremo(
    YoumodStub,
    SanremoYOUMode.SLOT_CONTROLLING,
  ),
  'Move 2': {
    there: () => new Move2Stub(),
    away: () => {
      const machine = new Move2Stub();
      machine.goAway();
      return machine;
    },
    finding: [CONNECTS, MOVE2.OVERWRITE_SHOT_TIME],
    lettingGo: IS_LET_GO,
    // Each try is given up after five seconds, and at the end the machine as well.
    inVain: [CONNECTS, DISCONNECTS, CONNECTS, DISCONNECTS, DISCONNECTS],
    said: notThere('MOVE2'),
    covers: [text('MOVE2', 'TRYING_ESTABLISHING_CONNECTION')],
  },
  Gaggiuino: imported('GAGGIUINO', 'GET /api/system/status'),
  GaggiMate: imported('GAGGIMATE', 'GET /api/status'),
};

/** From the opening of a brew to its end: how its machine is looked for, held and let go. */
describe('The machine of a brew', () => {
  let driver: BrewSessionDriver;
  const { expectUnseen, openEspresso, openBaristaMode, commands } =
    useBrewSession((own) => (driver = own));

  /** What went over the wire since the last look. */
  let sent: () => readonly string[];

  beforeEach(() => {
    const wire = tapWire();
    let seen = 0;
    sent = () => {
      const from = seen;
      seen = wire.length;
      return wire.slice(from);
    };
  });

  const open = (machine: MachineStub, otherMethod: object = {}) =>
    openEspresso({
      machine,
      otherMethod,
      scale: undefined,
      dose: undefined,
      unanswered: true,
    });

  for (const [name, kind] of Object.entries(KINDS)) {
    const { finding, lettingGo = [] } = kind;

    describe(`that is a ${name}`, () => {
      it('is found as the form opens, below a message', async () => {
        await open(kind.there());

        expect(sent()).toEqual(finding);
        expect(driver.machineIs()).toBe('there');
        expect(driver.isCovered()).toBeFalse();
        const { waits, messages } = driver.result();
        expect(waits).toEqual(kind.covers);
        expect(messages).toEqual([]);
      });

      it('is looked for once where it is away, and that is said', async () => {
        expectUnseen(
          (kind.logged ?? []).map((what) => jasmine.stringContaining(what)),
        );
        await open(kind.away());
        await driver.wait(40_000);

        expect(sent()).toEqual(kind.inVain);
        expect(driver.machineIs()).toBe('away');
        expect(driver.isCovered()).toBeFalse();
        expect(driver.result().messages).toEqual([kind.said]);
      });

      it('is let go as the form is left', async () => {
        await open(kind.there());
        sent();

        await driver.leave();
        expect(sent()).toEqual(lettingGo);
        await driver.wait(20_000);
        expect(sent()).toEqual([]);
      });

      it('is held a moment longer than its method, and looked for anew once that is back', async () => {
        await open(kind.there());
        sent();

        await driver.changeMethod(FOLLOWS_AFTER_MS - 1);
        expect(sent()).toEqual([]);
        expect(driver.machineIs()).toBe('there');
        await driver.wait(1);
        expect(sent()).toEqual(lettingGo);
        expect(driver.machineIs()).toBeUndefined();

        await driver.changeMethod();
        expect(sent()).toEqual(finding);
        expect(driver.machineIs()).toBe('there');
        expect(driver.result().messages).toEqual([]);
      });

      it('is let go and found twice where another method is chosen and taken back at once', async () => {
        await open(kind.there());
        sent();

        await driver.changeMethod(50);
        await driver.changeMethod();
        expect(sent()).toEqual([
          ...lettingGo,
          ...finding,
          ...lettingGo,
          ...finding,
        ]);
        expect(driver.machineIs()).toBe('there');
        expect(driver.result().messages).toEqual([]);
      });

      if (name !== 'Move 2') {
        it('is looked for again only with its method, as the form offers nothing else', async () => {
          expectUnseen(jasmine.anything());
          await open(kind.away());
          await driver.wait(1000);

          await expectAsync(driver.connectMachineAgain()).toBeRejected();
          sent();
          await driver.changeMethod();
          await driver.changeMethod();
          expect(sent()).toEqual(kind.inVain);
          expect(driver.result().messages).toEqual([kind.said, kind.said]);
        });
      }
    });
  }

  it('is let go before the next one is looked for', async () => {
    const next = new Move2Stub();
    next.install();
    await open(aMeticulous(), { machine: next });
    sent();

    await driver.changeMethod();
    expect(sent()).toEqual([CLOSES_SOCKET, ...KINDS['Move 2'].finding]);
    await driver.changeMethod();
    expect(sent()).toEqual([...IS_LET_GO, ...KINDS.Meticulous.finding]);
    next.uninstall();
  });

  describe('that is a Move 2 and has gone out of reach', () => {
    let machine: Move2Stub;

    beforeEach(async () => {
      machine = new Move2Stub();
      await open(machine);
      machine.goAway();
      await driver.wait(100);
      sent();
    });

    it('is looked for by its driver, without a message over the form', async () => {
      expect(driver.machineIs()).toBe('away');
      await driver.wait(3000);
      expect(sent()).toEqual([CONNECTS]);
      expect(driver.isCovered()).toBeFalse();

      machine.comeBack();
      await driver.wait(15_000);
      expect(sent()).toEqual([DISCONNECTS, CONNECTS]);
      expect(driver.machineIs()).toBe('there');
    });

    it('is let go and looked for anew with "Connect again", also without a message over the form', async () => {
      machine.comeBack();
      await driver.connectMachineAgain();

      expect(sent()).toEqual([DISCONNECTS, ...KINDS['Move 2'].finding]);
      expect(driver.machineIs()).toBe('there');
      expect(driver.isCovered()).toBeFalse();
      expect(driver.result().messages).toEqual([
        text('MOVE2', 'RECONNECTION_COULD_BE_ESTABLISHED'),
      ]);
    });

    it('is looked for on after "Connect again" in vain, until the form is left', async () => {
      await driver.connectMachineAgain();
      await driver.wait(40_000);
      expect(driver.machineIs()).toBe('away');
      expect(sent().filter((line) => line === CONNECTS).length).toBeGreaterThan(
        4,
      );

      await driver.leave();
      expect(sent()).toEqual([DISCONNECTS]);
      machine.comeBack();
      await driver.wait(20_000);
      expect(sent()).toEqual([]);
      expect(commands()).not.toContain(MOVE2.START);
    });
  });

  describe('that answers late, where another method was chosen and taken back meanwhile', () => {
    beforeEach(async () => {
      const machine = new XeniaStub();
      machine.answersAfter = 3000;
      await open(machine);
      await driver.wait(6000);
      expect(driver.machineIs()).toBe('there');
      await driver.changeMethod();

      // The first search goes on for 3 s, and the second one begins after a third of that.
      await driver.changeMethod();
      await driver.changeMethod(100);
      await driver.changeMethod(1000);
      expect(driver.machineIs()).toBe('looked for');
      expect(driver.isCovered()).toBeTrue();
    });

    it('is looked for until the search is over that was begun last', async () => {
      await driver.wait(1200);
      expect(driver.machineIs()).toBe('looked for');
      await driver.wait(1500);
      expect(driver.machineIs()).toBe('looked for');
    });

    itKnownWrong(
      'is looked for below its message until then',
      'the end of the search before takes that off the form',
      async () => {
        await driver.wait(1200);
        expect(driver.isCovered()).toBeTrue();
      },
    );

    it('is there with the answer to the last search', async () => {
      await driver.wait(9000);
      expect(driver.machineIs()).toBe('there');
      expect(driver.isCovered()).toBeFalse();
    });
  });

  for (const [name, stub] of [
    ['Sanremo YOU', SanremoStub],
    ['Sanremo YOU with YOUmod', YoumodStub],
  ] as const) {
    describe(`that is a ${name} in the barista mode`, () => {
      it('is listened to as soon as it is found, until the page is left', async () => {
        await openBaristaMode({ machine: new stub() });
        expect(sent().slice(0, 2)).toEqual([RUNTIME, OPENS_SOCKET]);
        expect(driver.machineIs()).toBe('there');

        await driver.leave();
        expect(sent().at(-1)).toBe(CLOSES_SOCKET);
        await driver.wait(20_000);
        expect(sent()).toEqual([]);
      });

      it('is looked for again with a tap where it was away', async () => {
        expectUnseen([jasmine.stringContaining('deviceConnected')]);
        const machine = Object.assign(new stub(), { unreachable: true });
        await openBaristaMode({ machine, unanswered: true });
        expect(sent()).toEqual([RUNTIME]);
        expect(driver.machineIs()).toBe('away');

        machine.unreachable = false;
        await driver.barista.connectMachineAgain();
        await driver.wait(1000);
        expect(sent()[0]).toBe(RUNTIME);
        expect(driver.machineIs()).toBe('there');
        expect(driver.barista.connections().machine).toBeTrue();
      });
    });
  }
});
