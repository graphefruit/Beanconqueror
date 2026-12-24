import {
  SanremoStub,
  SHOT_ENDED,
  START_P1,
  STOP_P1,
} from '../../__tests__/machine-stubs';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { advance, settle } from '../../../test-utils/fake-clock';
import type { SanremoBrewMachine } from '../sanremo';
import { NotedBrew } from './noted-brew';
import { useSanremo } from './use-sanremo';

/**
 * A coffee that has run dry looks the same whether the machine brews on or has
 * ended the shot by itself, and the command that stops the one starts the other.
 */
describe('SanremoBrewMachine, whose coffee has run dry', () => {
  const { brewAt, listen, listenTo, received } = useSanremo();

  let stub: SanremoStub;
  let machine: SanremoBrewMachine;
  let brew: NotedBrew;
  const params = { selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING };

  beforeEach(async () => {
    params.selectedMode = SanremoYOUMode.PROFILE_P1_CONTROLLING;
    stub = new SanremoStub();
    machine = await brewAt(stub, { params });
    brew = new NotedBrew();
    await listenTo(machine, brew);
    await machine.start();
    await advance(3000);
    brew.forget();
  });

  const expectNoStop = async (stopped = machine.stop('ranDry')) => {
    expect(await settle(stopped)).toBe('notRunning');
    expect(received()).toEqual([START_P1]);
  };

  it('is stopped once it has shown that it brews on, and says so', async () => {
    const asked = Date.now();
    expect(await settle(machine.stop('ranDry'))).toBe('confirmed');

    expect(received()).toEqual([START_P1, STOP_P1]);
    const { at } = stub.received[1];
    expect(at - asked).toBeGreaterThanOrEqual(900);
    expect(at - asked).toBeLessThan(1500);
    expect(stub.brews).toBeFalse();
    expect(brew.heard()).toEqual(['ended', SHOT_ENDED]);
  });

  it('is sent nothing once it stands', async () => {
    stub.endShot();
    await advance(1000);
    await expectNoStop();
    expect(brew.heard()).toEqual(['ended']);
  });

  it('is sent nothing when it has just ended the shot, and shows that later', async () => {
    stub.holdReports();
    stub.endShot();
    const stopped = machine.stop('ranDry');
    await advance(500);
    stub.releaseReports();
    await expectNoStop(stopped);
    expect(stub.brews).toBeFalse();
  });

  it('is sent nothing for the next shot, also when that begins only now', async () => {
    const stopped = machine.stop('ranDry');
    stub.endShot();
    await advance(400);
    stub.pressProgram(1);
    await expectNoStop(stopped);
    await expectNoStop();
    expect(stub.brews).toBeTrue();
  });

  it('is sent nothing any more when the brew goes on, but stopped with its "Done"', async () => {
    const stopped = machine.stop('ranDry');
    await advance(300);
    listen(machine, brew, { resumed: true });
    const done = machine.stop('brewOver');
    expect(await settle(Promise.all([stopped, done]))).toEqual([
      'notRunning',
      'confirmed',
    ]);
    expect(received()).toEqual([START_P1, STOP_P1]);
  });

  it('is told nothing after a stop that nothing has confirmed: the user is at it by then', async () => {
    stub.ignoresStops = true;
    expect(await settle(machine.stop('weightReached'))).toBe('failed');
    const { length } = received();
    expect(await settle(machine.stop('ranDry'))).toBe('notRunning');
    expect(received().length).toBe(length);
  });

  it('is told nothing by a brew that only records', async () => {
    params.selectedMode = SanremoYOUMode.LISTENING;
    await expectNoStop();
    expect(stub.brews).toBeTrue();
  });
});
