import { Subscription } from 'rxjs';

import { Preparation } from '../../classes/preparation/preparation';
import { deviceOfMethod } from '../../classes/preparationDevice';
import { Move2Device } from '../../classes/preparationDevice/move2/move2Device';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../test-utils/fake-clock';
import { FakeMove2 } from '../../test-utils/fake-move2';
import { readMove2 } from '../move2-reading';

describe('readMove2', () => {
  let move2: FakeMove2;
  let reading: Subscription;
  let told: string[];

  const listen = () => {
    const driver = deviceOfMethod(
      undefined,
      move2.method() as unknown as Preparation,
    ) as Move2Device;
    reading = readMove2(driver).subscribe({
      next: (now) =>
        told.push(
          now.state === 'connected'
            ? `connected, ${now.temperature}`
            : now.state,
        ),
      complete: () => told.push('end'),
    });
  };

  beforeEach(() => {
    installFakeClock();
    move2 = new FakeMove2();
    move2.install();
    told = [];
  });

  afterEach(async () => {
    reading.unsubscribe();
    await advance(30_000);
    discardPendingTimers();
    uninstallFakeClock();
    move2.remove();
  });

  it('counts as connected with the link itself, and tells of a temperature once one comes', async () => {
    listen();
    await advance(500);
    expect(told).toEqual(['connecting', 'connected, undefined']);

    move2.reportPressure(0);
    await advance(1000);
    move2.reportTemperature(93);
    move2.reportPressure(2.4);
    await advance(500);
    expect(told.slice(2)).toEqual(['connected, 93']);

    reading.unsubscribe();
    expect(move2.links).toEqual(['connect', 'disconnect']);
    expect(move2.writes).toBe(0);
  });

  it('stays connected however long it reports nothing', async () => {
    listen();
    await advance(60_000);
    expect(told).toEqual(['connecting', 'connected, undefined']);
    expect(move2.links).toEqual(['connect']);
  });

  it('ends with the loss of the connection and does not connect again', async () => {
    listen();
    await advance(500);
    move2.ble.goOutOfReach();
    await advance();
    move2.ble.inReach = true;
    await advance(30_000);

    expect(told.slice(-2)).toEqual(['lost', 'end']);
    expect(move2.connects).toBe(1);
  });

  it('leaves one that connects only after it was given up', async () => {
    let connected: () => void = () => undefined;
    const plugin = (
      window as unknown as {
        ble: Record<'connect', (...args: never[]) => void>;
      }
    ).ble;
    spyOn(plugin, 'connect').and.callFake(
      (_id: string, done: () => void) => (connected = done),
    );
    listen();
    await advance(1000);
    reading.unsubscribe();
    move2.links.length = 0;

    connected();
    expect(move2.links).toEqual(['disconnect']);
    expect(told).toEqual(['connecting']);

    // Somebody else has asked for it meanwhile: it is theirs now.
    const brew = move2.heldByBrew();
    await advance(500);
    move2.links.length = 0;
    connected();
    expect(move2.links).toEqual([]);
    brew.destroy();
  });

  it('tells of a loss of the machine that a brew holds, and leaves it to the brew', async () => {
    const brew = move2.heldByBrew();
    await advance(500);
    listen();
    await advance();
    expect(told).toEqual(['connecting', 'connected, undefined']);
    move2.reportTemperature(92);
    await advance(250);
    expect(told.at(-1)).toBe('connected, 92');

    move2.links.length = 0;
    move2.ble.goOutOfReach();
    await advance(250);
    expect(told.slice(-2)).toEqual(['lost', 'end']);
    expect(move2.links).toEqual([]);
    brew.destroy();
  });
});
