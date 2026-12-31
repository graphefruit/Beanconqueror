import { itKnownWrong } from '../../test-utils/known-wrong';
import { BrewSessionDriver } from './brew-session-driver';
import { tapWire } from './fake-network';
import {
  CONNECTS,
  DISCONNECTS,
  MACHINE_KINDS,
  RUNTIME,
  textOf,
} from './machine-kinds';
import {
  aMeticulous,
  CLOSES_SOCKET,
  MachineStub,
  MeticulousStub,
  OPENS_SOCKET,
  SanremoStub,
} from './machine-stubs';
import { MOVE2, Move2Stub } from './move2-stub';
import { SET_BACK } from './recorded-devices';
import { useBrewSession } from './use-brew-session';
import { XeniaStub } from './xenia-stub';
import { YoumodStub } from './youmod-stub';

/** The devices follow another method this long after it was chosen. */
const FOLLOWS_AFTER_MS = 150;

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

  for (const [name, kind] of Object.entries(MACHINE_KINDS)) {
    const { finding, lettingGo } = kind;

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
        expectUnseen(kind.logged.map((what) => jasmine.stringContaining(what)));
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

      it('is not looked for any more where the form is left before it has followed its method', async () => {
        await open(kind.there());
        await driver.changeMethod();
        sent();

        await driver.changeMethod(FOLLOWS_AFTER_MS - 100);
        await driver.leave();
        await driver.wait(20_000);
        expect(sent()).toEqual([]);
        expect(driver.result().waits).toEqual(kind.covers);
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
    expect(sent()).toEqual([CLOSES_SOCKET, ...MACHINE_KINDS['Move 2'].finding]);
    await driver.changeMethod();
    expect(sent()).toEqual([
      ...MACHINE_KINDS['Move 2'].lettingGo,
      ...MACHINE_KINDS.Meticulous.finding,
    ]);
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

      expect(sent()).toEqual([DISCONNECTS, ...MACHINE_KINDS['Move 2'].finding]);
      expect(driver.machineIs()).toBe('there');
      expect(driver.isCovered()).toBeFalse();
      expect(driver.result().messages).toEqual([
        textOf('MOVE2', 'RECONNECTION_COULD_BE_ESTABLISHED'),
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

  it('leaves no message on the app once it has answered, where the form was left while the next one was looked for', async () => {
    const next = new Move2Stub();
    next.install();
    next.goAway();
    await open(Object.assign(new XeniaStub(), { answersAfter: 5000 }), {
      machine: next,
    });
    await driver.changeMethod();
    expect(driver.machineIs()).toBe('looked for');
    expect(driver.isCovered()).toBeTrue();

    await driver.leave();
    await driver.wait(5000);
    expect(driver.isCovered()).toBeFalse();
    next.uninstall();
  });

  describe('that is a Meticulous and off, where another method is chosen before anybody knows that', () => {
    beforeEach(async () => {
      await openEspresso({
        machine: new MeticulousStub({
          profiles: { a: 'Profile' },
          unreachable: true,
          connectsAfter: 20_000,
        }),
        otherMethod: {},
        dose: undefined,
        unanswered: true,
      });
      // It is looked for without a message, so the form is free.
      expect(driver.machineIs()).toBe('looked for');
      expect(driver.isCovered()).toBeFalse();
      await driver.changeMethod();
      expect(driver.machineIs()).toBeUndefined();
    });

    itKnownWrong(
      'does not keep the form from opening to its end, which sets the scale back',
      'the form waits for the machine that was let go, whose driver never answers any more',
      async () => {
        await driver.wait(30_000);
        expect(driver.result().toScale).toEqual(SET_BACK);
      },
    );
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

    it('is looked for below its message until then', async () => {
      await driver.wait(1200);
      expect(driver.isCovered()).toBeTrue();
    });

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
