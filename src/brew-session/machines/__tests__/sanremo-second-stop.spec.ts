import {
  SanremoStub,
  START_P1,
  STOP_P1,
  STOP_P1_OVER_HTTP,
  stopOf,
} from '../../__tests__/machine-stubs';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { advance, settle } from '../../../test-utils/fake-clock';
import type { SanremoBrewMachine } from '../sanremo';
import { NotedBrew } from './noted-brew';
import { BARISTA, useSanremo } from './use-sanremo';

const NOT_CONFIRMED = 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_NOT_CONFIRMED';

/**
 * "Done" after a stop at the weight that was not confirmed. The machine may
 * have taken that one and stand by now, and the same command would start it.
 */
describe('SanremoBrewMachine, whose stop is asked for once more', () => {
  const { brewAt, listen, listenTo, giveBack, received } = useSanremo();

  let stub: SanremoStub;
  let machine: SanremoBrewMachine;
  let brew: NotedBrew;

  beforeEach(async () => {
    stub = new SanremoStub();
    machine = await brewAt(stub);
    brew = new NotedBrew();
    await listenTo(machine, brew);
    await machine.start();
    await advance(3000);
    brew.forget();
  });

  /** The stop at the weight, whose fate stays unknown as nothing is reported any more. */
  const stopInSilence = async () => {
    const stopped = machine.stop('weightReached');
    stub.silent = true;
    expect(await settle(stopped)).toBe('failed');
    expect(brew.heard()).toEqual([NOT_CONFIRMED]);
  };
  const notices = () =>
    brew.heard().filter((report) => report === NOT_CONFIRMED);

  it('is sent nothing when it turns out to stand', async () => {
    await stopInSilence();
    const again = machine.stop('brewOver');
    await advance(500);
    stub.silent = false;
    expect(await settle(again)).toBe('notRunning');
    expect(received()).toEqual([START_P1, STOP_P1]);
    expect(stub.brews).toBeFalse();
    expect(brew.heard()).toEqual([NOT_CONFIRMED, 'ended']);
  });

  it('is stopped once its reports show that it brews on', async () => {
    stub.ignoresStops = true;
    await stopInSilence();
    const again = machine.stop('brewOver');
    await advance(500);
    stub.ignoresStops = false;
    stub.silent = false;
    expect(await settle(again)).toBe('confirmed');
    expect(received()).toEqual([START_P1, STOP_P1, STOP_P1]);
    expect(stub.brews).toBeFalse();
  });

  it('goes by no report that was held up on its way and still shows the shot', async () => {
    const stopped = machine.stop('weightReached');
    stub.holdReports();
    expect(await settle(stopped)).toBe('failed');
    const again = machine.stop('brewOver');
    await advance(500);
    stub.releaseReports();
    expect(await settle(again)).toBe('notRunning');
    expect(received()).toEqual([START_P1, STOP_P1]);
    expect(stub.brews).toBeFalse();
  });

  it('is stopped at once when its reports have shown for long that it brews on', async () => {
    stub.ignoresStops = true;
    await stopInSilence();
    stub.silent = false;
    await advance(2000);
    const asked = Date.now();
    void machine.stop('brewOver');
    await advance();
    expect(stub.received.at(-1)).toEqual({ at: asked, command: STOP_P1 });
    expect(received()).toEqual([START_P1, STOP_P1, STOP_P1]);
  });

  it('says once more that nothing has confirmed it when the machine stays away', async () => {
    await stopInSilence();
    expect(await settle(machine.stop('brewOver'))).toBe('notConnected');
    expect(received()).toEqual([START_P1, STOP_P1]);
    expect(notices()).toEqual([NOT_CONFIRMED, NOT_CONFIRMED]);
  });

  it('is said once not to have confirmed a stop that was asked for twice by then', async () => {
    const stops = [machine.stop('weightReached'), machine.stop('brewOver')];
    stub.silent = true;
    expect(await settle(Promise.all(stops))).toEqual(['failed', 'failed']);
    expect(received()).toEqual([START_P1, STOP_P1]);
    expect(brew.heard()).toEqual([NOT_CONFIRMED]);
  });

  it('is sent nothing once it is given back, and the user hears of it', async () => {
    await stopInSilence();
    const again = machine.stop('brewOver');
    giveBack();
    expect(await settle(again)).toBe('notConnected');
    expect(received()).toEqual([START_P1, STOP_P1]);
    expect(notices()).toEqual([NOT_CONFIRMED, NOT_CONFIRMED]);
  });

  describe('after its connection broke right after the first one', () => {
    beforeEach(async () => {
      const stopped = machine.stop('weightReached');
      await advance(100);
      stub.dropSocket();
      stub.takeSockets();
      expect(await settle(stopped)).toBe('connectionLost');
    });

    it('is sent nothing by the first report, which does not show the stop yet', async () => {
      expect(await settle(machine.stop('brewOver'))).toBe('notRunning');
      expect(received()).toEqual([START_P1, STOP_P1]);
      expect(stub.brews).toBeFalse();
    });
  });

  it('is stopped over HTTP again when that did not get through', async () => {
    stub.dropSocket();
    stub.unreachable = true;
    expect(await settle(machine.stop('weightReached'))).toBe('failed');
    stub.unreachable = false;
    expect(await settle(machine.stop('brewOver'))).toBe('sent');
    expect(received()).toEqual([START_P1, STOP_P1_OVER_HTTP]);
    expect(stub.brews).toBeTrue();
    await advance(1000);
    expect(stub.brews).toBeFalse();
  });

  it('brews on when the brew goes on meanwhile', async () => {
    stub.ignoresStops = true;
    await stopInSilence();
    const again = machine.stop('brewOver');
    listen(machine, brew, { resumed: true });
    stub.ignoresStops = false;
    stub.silent = false;
    expect(await settle(again)).toBe('notRunning');
    await advance(3000);
    expect(received()).toEqual([START_P1, STOP_P1]);
    expect(stub.brews).toBeTrue();
  });
});

describe('SanremoBrewMachine, whose barista shot is stopped once more', () => {
  const { brewAt, listenTo, received } = useSanremo();

  it('is stopped also when the brew waits for the next shot by then', async () => {
    const stub = new SanremoStub();
    const machine = await brewAt(stub, {
      ...BARISTA,
      params: { selectedMode: SanremoYOUMode.LISTENING_AND_CONTROLLING },
    });
    await listenTo(machine);
    stub.pressProgram(2);
    await advance(3000);
    stub.ignoresStops = true;
    const stopped = machine.stop('weightReached');
    stub.silent = true;
    expect(await settle(stopped)).toBe('failed');

    const again = machine.stop('brewOver');
    await listenTo(machine);
    stub.ignoresStops = false;
    stub.silent = false;
    expect(await settle(again)).toBe('confirmed');
    expect(received()).toEqual([stopOf(2), stopOf(2)]);
  });
});
