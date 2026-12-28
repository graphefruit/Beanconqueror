import {
  SanremoStub,
  SHOT_ENDED,
  START_P1,
  startOf,
  STOP_P1,
  STOP_P1_OVER_HTTP,
} from '../../__tests__/machine-stubs';
import { ESCAPE, teaDoses, YoumodStub } from '../../__tests__/youmod-stub';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { advance, settle } from '../../../test-utils/fake-clock';
import type { SanremoBrewMachine } from '../sanremo';
import { NotedBrew } from './noted-brew';
import { useSanremo } from './use-sanremo';

const START_OF_PLACE_12 = teaDoses(ESCAPE, 2, 11);

/**
 * "Done", "Reset" and "Start" in a row. The driver watches a stop for two seconds or
 * more, and stops a shot that begins in them as well: it takes that for the one before,
 * running again.
 */
describe('SanremoBrewMachine, started again right after a stop', () => {
  const { brewAt, listen, listenTo, giveBack, received } = useSanremo();

  let stub: SanremoStub;
  let machine: SanremoBrewMachine;
  let stopped: ReturnType<typeof machine.stop>;
  /** The next one. */
  let brew: NotedBrew;

  /** A shot of three seconds, whose stop has been asked for by then. */
  const brewAndStop = async (at: SanremoStub) => {
    stub = at;
    machine = await brewAt(stub);
    const end = await listenTo(machine);
    await machine.start();
    await advance(3000);
    stopped = machine.stop('brewOver');
    end();
  };
  /** As the form does it with a tap. */
  const startAgain = () => {
    brew = new NotedBrew();
    const end = listen(machine, brew);
    return { end, started: machine.start() };
  };
  const choose = (selectedMode: SanremoYOUMode) =>
    Object.assign(stub.brewParams, { selectedMode });
  /** Milliseconds from the first stop to the last command. */
  const waited = () =>
    stub.received.at(-1).at -
    stub.received.find(({ command }) => command === STOP_P1).at;

  for (const [ms, sentAfter] of [
    [0, 2000],
    [700, 2000],
    [1200, 2000],
    [1900, 2000],
    [2100, 2100],
  ] as const) {
    it(`brews a shot that is asked for ${ms} ms after the stop, once that is confirmed`, async () => {
      await brewAndStop(new SanremoStub());
      await advance(ms);
      const { started } = startAgain();
      await settle(started);
      expect(received()).toEqual([START_P1, STOP_P1, START_P1]);
      expect(waited()).toBe(sentAfter);

      await advance(10_000);
      expect(received().length).toBe(3);
      expect(stub.brews).toBeTrue();
      const isLate = sentAfter > ms;
      expect(brew.heard()).toEqual(
        isLate ? ['startsLate', 'P1 started'] : ['P1 started'],
      );
    });
  }

  describe('waits for the brew to get ready as well', () => {
    let late: ReturnType<typeof startAgain>;
    let asked: jasmine.Spy<NotedBrew['startsLate']>;
    let ready: (isWanted?: boolean) => void;

    beforeEach(async () => {
      await brewAndStop(new SanremoStub());
      await advance(700);
      late = startAgain();
      asked = spyOn(brew, 'startsLate').and.returnValue(
        new Promise((resolve) => {
          ready = (isWanted = true) => resolve(isWanted);
        }),
      );
    });

    it('from the moment on in which the stop is confirmed', async () => {
      await advance(1299);
      expect(asked).not.toHaveBeenCalled();
      await advance(1);
      expect(asked).toHaveBeenCalledTimes(1);
      await advance(500);
      expect(received()).toEqual([START_P1, STOP_P1]);

      ready();
      await settle(late.started);
      expect(received()).toEqual([START_P1, STOP_P1, START_P1]);
      expect(waited()).toBe(2500);
    });

    for (const [name, end] of [
      ['its own stop is asked for', () => void machine.stop('brewOver')],
      ['the brew has ended', () => late.end()],
      ['the app is to record only', () => choose(SanremoYOUMode.LISTENING)],
    ] as const) {
      it(`and is not started any more once ${name} by then`, async () => {
        await advance(1500);
        end();
        ready();
        await settle(late.started);
        await advance(10_000);
        expect(received()).toEqual([START_P1, STOP_P1]);
        expect(stub.brews).toBeFalse();
      });
    }

    it('and is not started any more where the brew does not want it by then', async () => {
      await advance(1500);
      ready(false);
      await settle(late.started);
      await advance(10_000);
      expect(received()).toEqual([START_P1, STOP_P1]);
      expect(machine.startWaits()).toBeFalse();
    });
  });

  it('says that its shot is still to come as long as the start waits, and names the weight of the brew all the time', async () => {
    const at36g = jasmine.objectContaining({ grams: 36 });
    await brewAndStop(new SanremoStub({ stopAtWeight: 36 }));
    await advance(700);
    expect(machine.startWaits()).toBeFalse();
    const takenBack = startAgain();
    expect(machine.startWaits()).toBeTrue();
    void machine.stop('brewOver');
    takenBack.end();
    expect(machine.startWaits()).withContext('taken back').toBeFalse();

    const { started } = startAgain();
    expect(machine.startWaits()).toBeTrue();
    expect(machine.weightStop()).toEqual(at36g);
    await settle(Promise.all([takenBack.started, started]));
    expect(machine.startWaits()).withContext('gone out').toBeFalse();
    expect(machine.weightStop()).toEqual(at36g);
  });

  it('tells the brew nothing of the shot before, also where that shows only now as it was stopped so early', async () => {
    stub = new SanremoStub();
    machine = await brewAt(stub);
    const end = await listenTo(machine);
    const first = machine.start();
    void machine.stop('brewOver');
    end();
    await advance(700);
    expect(received()).toEqual([START_P1, STOP_P1]);

    await settle(Promise.all([first, startAgain().started]));
    await advance(3000);
    expect(received()).toEqual([START_P1, STOP_P1, START_P1]);
    expect(brew.heard()).toEqual(['startsLate', 'P1 started']);
  });

  it('brews one of a place as well, which takes another way to the machine', async () => {
    const mode = SanremoYOUMode.SLOT_CONTROLLING;
    await brewAndStop(new YoumodStub({ mode, place: 12 }));
    await advance(700);
    await settle(startAgain().started);
    await advance(10_000);
    expect(received()).toEqual([
      ...START_OF_PLACE_12,
      STOP_P1,
      ...START_OF_PLACE_12,
    ]);
    expect(stub.brews).toBeTrue();
  });

  it('brews the program that is chosen by then', async () => {
    await brewAndStop(new SanremoStub());
    await advance(700);
    const { started } = startAgain();
    choose(SanremoYOUMode.PROFILE_P2_CONTROLLING);
    await settle(started);
    expect(received()).toEqual([START_P1, STOP_P1, startOf('p2')]);
  });

  it('waits for no more than the driver does, which gives a stop up that the machine does not take', async () => {
    const deaf = new SanremoStub();
    deaf.ignoresStops = true;
    await brewAndStop(deaf);
    const { started } = startAgain();
    expect(await settle(stopped)).toBe('failed');
    const givenUp = Date.now();
    await settle(started);
    expect(received()).toEqual([START_P1, STOP_P1, STOP_P1, START_P1]);
    expect(stub.received.at(-1).at).toBe(givenUp);
  });

  describe('is started with the tap itself', () => {
    const expectStartAtOnce = async () => {
      const at = Date.now();
      void startAgain();
      await advance();
      expect(stub.received.at(-1)).toEqual({ at, command: START_P1 });
      expect(brew.heard()).withContext('the brew is ready').toEqual([]);
    };

    it('after a shot that has ended by itself, for which no stop was needed', async () => {
      stub = new SanremoStub();
      machine = await brewAt(stub);
      const end = await listenTo(machine);
      await machine.start();
      await advance(3000);
      stub.endShot();
      await advance(400);
      expect(await settle(machine.stop('brewOver'))).toBe('notRunning');
      end();
      await expectStartAtOnce();
    });

    it('after a stop over HTTP, which nothing confirms', async () => {
      stub = new SanremoStub();
      machine = await brewAt(stub);
      const end = await listenTo(machine);
      await machine.start();
      await advance(3000);
      stub.dropSocket();
      expect(await settle(machine.stop('brewOver'))).toBe('sent');
      expect(received().at(-1)).toBe(STOP_P1_OVER_HTTP);
      end();
      await expectStartAtOnce();
    });
  });

  describe('is started with the tap itself, which takes back a stop that the app still holds back,', () => {
    /** A shot whose start was asked for so long ago; resolves how its brew ends. */
    const brewFor = async (ms: number, answersAfter = 0) => {
      stub = new SanremoStub();
      machine = await brewAt(stub);
      const end = await listenTo(machine);
      stub.answersAfter = answersAfter;
      void machine.start();
      await advance(ms);
      return end;
    };
    const expectStarted = async (held: ReturnType<typeof machine.stop>) => {
      const before = received();
      const at = Date.now() + stub.answersAfter;
      void startAgain();
      expect(await settle(held)).toBe('notRunning');
      await advance(10_000);
      expect(received()).toEqual([...before, START_P1]);
      expect(stub.received.at(-1).at).toBe(at);
      expect(stub.brews).toBeTrue();
    };

    it('as the shot before does not show yet', async () => {
      const end = await brewFor(1200, 1000);
      const held = machine.stop('brewOver');
      end();
      await advance(200);
      await expectStarted(held);
    });

    it('as nothing has confirmed the stop before that', async () => {
      const end = await brewFor(3000);
      const unconfirmed = machine.stop('weightReached');
      stub.silent = true;
      expect(await settle(unconfirmed)).toBe('failed');
      const held = machine.stop('brewOver');
      end();
      stub.silent = false;
      await expectStarted(held);
    });

    it('as the coffee has only run dry', async () => {
      const end = await brewFor(3000);
      const held = machine.stop('ranDry');
      end();
      await advance(300);
      await expectStarted(held);
    });
  });

  describe('is not started any more', () => {
    beforeEach(async () => {
      await brewAndStop(new SanremoStub());
      await advance(700);
    });
    /** Nothing goes out any more, also long after the stop of the shot before. */
    const expectNoStart = async (
      started: Promise<void>,
      told: readonly string[] = [],
    ) => {
      await settle(started);
      await advance(10_000);
      expect(received()).toEqual([START_P1, STOP_P1]);
      expect(stub.brews).toBeFalse();
      expect(brew.heard()).toEqual([...told]);
    };

    for (const [cause, told] of [
      ['brewOver', []],
      ['weightReached', [SHOT_ENDED]],
    ] as const) {
      it(`once its own stop is asked for in the wait (${cause})`, async () => {
        const { started, end } = startAgain();
        await advance(500);
        // The one that is under way holds for it as well.
        const again = machine.stop(cause);
        end();
        await expectNoStart(started, told);
        expect(await settle(again)).toBe('confirmed');
      });
    }

    it('once the app is to record only by then', async () => {
      const { started } = startAgain();
      choose(SanremoYOUMode.LISTENING);
      await expectNoStart(started);
    });

    it('by a "Done" that comes once the app is to record only', async () => {
      const { started } = startAgain();
      choose(SanremoYOUMode.LISTENING);
      void machine.stop('brewOver');
      choose(SanremoYOUMode.PROFILE_P1_CONTROLLING);
      await expectNoStart(started);
    });

    it('once the brew has ended in the wait, as when the form is left', async () => {
      const { started, end } = startAgain();
      await advance(500);
      end();
      await expectNoStart(started);
    });

    it('once the machine is given back in the wait', async () => {
      const { started, end } = startAgain();
      await advance(500);
      end();
      giveBack();
      expect(await settle(stopped)).toBe('aborted');
      await expectNoStart(started);
    });

    it('once the brew goes on in the wait, which starts nothing at a machine', async () => {
      const { started } = startAgain();
      await advance(500);
      void machine.stop('brewOver');
      listen(machine, brew, { resumed: true });
      await expectNoStart(started);
    });
  });

  it('starts once when it is asked for anew after a "Done" in the wait', async () => {
    await brewAndStop(new SanremoStub());
    await advance(300);
    const first = startAgain();
    await advance(300);
    void machine.stop('brewOver');
    first.end();
    await advance(300);
    const { started } = startAgain();
    await settle(Promise.all([first.started, started]));
    await advance(10_000);
    expect(received()).toEqual([START_P1, STOP_P1, START_P1]);
    expect(stub.brews).toBeTrue();
  });
});
