import {
  SanremoStub,
  START_P1,
  STOP_P1,
  STOP_P1_OVER_HTTP,
} from '../../__tests__/machine-stubs';
import {
  ESCAPE,
  HOLDS_NO_TARGET,
  HOLDS_TARGET,
  teaDoses,
  YoumodStub,
} from '../../__tests__/youmod-stub';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { advance, settle } from '../../../test-utils/fake-clock';
import type { MachineStopCause } from '../../rules/machine-stop-rules';
import type { SanremoBrewMachine } from '../sanremo';
import { NotedBrew } from './noted-brew';
import { useSanremo } from './use-sanremo';

const NOT_STARTED = 'PREPARATION_DEVICE.SHOT_START_FAILED';
const SHOT_ENDED = 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.SHOT_ENDED';
const NOT_CONFIRMED = 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_NOT_CONFIRMED';
const [HOLD] = teaDoses(HOLDS_TARGET);
const [LET_GO] = teaDoses(HOLDS_NO_TARGET);
const START_OF_PLACE_12 = teaDoses(ESCAPE, 2, 11);

/**
 * "Done" right after "Start": the machine shows a shot only a moment after its
 * start, and the start itself may still be on its way.
 */
describe('SanremoBrewMachine, whose shot is stopped before it shows', () => {
  const { brewAt, listen, listenTo, giveBack, received } = useSanremo();

  let stub: SanremoStub;
  let machine: SanremoBrewMachine;
  let brew: NotedBrew;

  beforeEach(() => (brew = new NotedBrew()));

  /** The machine stands and is connected, as before the second brew of a form. */
  const connected = async (at: SanremoStub) => {
    stub = at;
    machine = await brewAt(stub);
    const end = await listenTo(machine);
    end();
    await advance(1000);
  };

  /** Two taps, one right after the other. */
  const startAndStop = (cause: MachineStopCause = 'brewOver') => {
    const end = listen(machine, brew);
    const started = machine.start();
    const stopped = machine.stop(cause);
    end();
    return { started, stopped };
  };

  /** What becomes of a stop, and after how many milliseconds. */
  const lasting = async (stopped: ReturnType<typeof machine.stop>) => {
    const from = Date.now();
    return [await settle(stopped), Date.now() - from];
  };

  /** A YOUmod that hears first that the brew holds a weight, and answers slowly. */
  const slowToStart = async () => {
    await connected(new YoumodStub({ stopAtWeight: 36 }));
    stub.answersAfter = 1000;
  };

  for (const [cause, told] of [
    ['brewOver', []],
    ['weightReached', [SHOT_ENDED]],
  ] as const) {
    it(`stops it as soon as it shows (${cause})`, async () => {
      await connected(new SanremoStub());
      const { stopped } = startAndStop(cause);
      expect(await settle(stopped)).toBe('confirmed');
      expect(received()).toEqual([START_P1, STOP_P1]);
      const [start, stop] = stub.received.map(({ at }) => at);
      expect(stop - start).toBeLessThan(1000);
      expect(brew.heard()).toEqual([...told]);
    });
  }

  it('stops it also when its start still waits in the driver', async () => {
    await slowToStart();
    const { stopped } = startAndStop();
    await advance(500);
    expect(received()).toEqual([]);
    expect(await settle(stopped)).toBe('confirmed');
    expect(received()).toEqual([HOLD, START_P1, STOP_P1, LET_GO]);
  });

  it('stops one of a place, whose start is three requests', async () => {
    const mode = SanremoYOUMode.SLOT_CONTROLLING;
    await connected(new YoumodStub({ mode, place: 12, placeReports: 0 }));
    stub.answersAfter = 1000;
    const { stopped } = startAndStop();
    expect(await settle(stopped)).toBe('confirmed');
    expect(received()).toEqual([...START_OF_PLACE_12, STOP_P1]);
  });

  it('stops the first one, too, with which the connection still opens', async () => {
    stub = new SanremoStub();
    machine = await brewAt(stub);
    stub.answersAfter = 1000;
    const { stopped } = startAndStop();
    expect(await settle(stopped)).toBe('confirmed');
    expect(received()).toEqual([START_P1, STOP_P1]);
  });

  it('stops it once when both the weight and the end ask for it', async () => {
    await connected(new SanremoStub());
    const { stopped } = startAndStop('weightReached');
    const again = machine.stop('brewOver');
    expect(await settle(Promise.all([stopped, again]))).toEqual([
      'confirmed',
      'confirmed',
    ]);
    expect(received()).toEqual([START_P1, STOP_P1]);
    expect(brew.heard()).toEqual([SHOT_ENDED]);
  });

  describe('and that has no connection by then', () => {
    it('goes over HTTP when it breaks', async () => {
      await connected(new SanremoStub());
      const { stopped } = startAndStop();
      await advance(200);
      stub.dropSocket();
      expect(await settle(stopped)).toBe('sent');
      expect(received()).toEqual([START_P1, STOP_P1_OVER_HTTP]);
    });

    it('goes over HTTP when the brew is left before its start has gone out', async () => {
      await slowToStart();
      const { stopped } = startAndStop();
      giveBack();
      expect(await settle(stopped)).toBe('sent');
      expect(received()).toEqual([HOLD, START_P1, STOP_P1_OVER_HTTP]);
    });

    it('goes over HTTP when the brew is left before the connection has opened', async () => {
      stub = new SanremoStub();
      machine = await brewAt(stub);
      stub.answersAfter = 1000;
      const { stopped } = startAndStop();
      giveBack();
      expect(await settle(stopped)).toBe('sent');
      expect(received()).toEqual([START_P1, STOP_P1_OVER_HTTP]);
    });

    it('says that one of a place may run on, which has no such way', async () => {
      const mode = SanremoYOUMode.SLOT_CONTROLLING;
      await connected(new YoumodStub({ mode, place: 12 }));
      const { stopped } = startAndStop();
      await advance(200);
      giveBack();
      expect(await settle(stopped)).toBe('notConnected');
      expect(received()).toEqual(START_OF_PLACE_12);
      expect(brew.heard()).toEqual([NOT_CONFIRMED]);
    });
  });

  describe('and whose start failed', () => {
    beforeEach(async () => {
      await connected(new SanremoStub());
      stub.answersAfter = 1000;
      stub.unreachable = true;
    });

    it('leaves the next one alone, which someone starts at the machine', async () => {
      const { started, stopped } = startAndStop();
      await expectAsync(settle(started)).toBeRejected();
      expect(await settle(stopped)).toBe('notRunning');
      stub.pressProgram(1);
      await advance(5000);
      expect(received()).toEqual([]);
      expect(brew.heard()).toEqual([NOT_STARTED]);
    });

    it('stops it when only the answer to the start got lost', async () => {
      const { started, stopped } = startAndStop();
      stub.pressProgram(1);
      await expectAsync(settle(started)).toBeRejected();
      expect(await settle(stopped)).toBe('confirmed');
      expect(received()).toEqual([STOP_P1]);
    });

    it('says no more of it when the brew is left', async () => {
      const { started, stopped } = startAndStop();
      giveBack();
      await expectAsync(settle(started)).toBeRejected();
      await settle(stopped);
      expect(brew.heard()).toEqual([NOT_STARTED]);
    });
  });

  it('gives up when it does not come', async () => {
    await connected(new SanremoStub());
    const { stopped } = startAndStop();
    await advance(100);
    // The machine took the start and brews nothing.
    stub.endShot();
    expect(await lasting(stopped)).toEqual(['notRunning', 5900]);

    stub.pressProgram(2);
    await advance(5000);
    expect(received()).toEqual([START_P1]);
  });

  it('does not wait for one that was there and is over', async () => {
    await connected(new SanremoStub());
    listen(machine, brew);
    await machine.start();
    await advance(1000);
    stub.endShot();
    await advance(500);
    expect(brew.heard()).toEqual(['P1 started', 'ended']);
    expect(await lasting(machine.stop('brewOver'))).toEqual(['notRunning', 0]);
  });

  describe('by a brew that goes on after all', () => {
    let stopped: ReturnType<typeof machine.stop>;

    beforeEach(async () => {
      await connected(new SanremoStub());
      ({ stopped } = startAndStop());
    });

    it('lets it run', async () => {
      listen(machine, brew, { resumed: true });
      expect(await settle(stopped)).toBe('notRunning');
      await advance(3000);
      expect(received()).toEqual([START_P1]);
    });

    it('stops it when that is asked for once more', async () => {
      listen(machine, brew, { resumed: true });
      const again = machine.stop('brewOver');
      expect(await settle(stopped)).toBe('notRunning');
      expect(await settle(again)).toBe('confirmed');
      expect(received()).toEqual([START_P1, STOP_P1]);
    });

    it('lets the one of its next start run', async () => {
      await machine.start();
      expect(await settle(stopped)).toBe('notRunning');
      await advance(3000);
      expect(received()).toEqual([START_P1, START_P1]);
    });
  });
});
