import { SanremoStub } from '../../__tests__/machine-stubs';
import { YoumodStub } from '../../__tests__/youmod-stub';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { advance, settle } from '../../../test-utils/fake-clock';
import type { SanremoBrewMachine } from '../sanremo';
import { NotedBrew } from './noted-brew';
import { BARISTA, useSanremo } from './use-sanremo';

const { LISTENING, LISTENING_AND_CONTROLLING, SLOT_CONTROLLING } =
  SanremoYOUMode;

/** How a brew hears of its Sanremo YOU: its shots, and what it measures meanwhile. */
describe('SanremoBrewMachine, listened to', () => {
  const { brewAt, listen, listenTo, received, reading } = useSanremo();

  let stub: SanremoStub;
  let brew: NotedBrew;

  beforeEach(() => {
    stub = new SanremoStub({ mode: LISTENING });
    brew = new NotedBrew();
  });

  /** How many readings come in the next second. */
  const readingsInASecond = async () => {
    const { length } = brew.frames();
    await advance(1000);
    return brew.frames().length - length;
  };

  it('is neither connected nor read before', async () => {
    await brewAt(stub);
    await advance(5000);
    expect(stub.connections).toBe(0);
    expect(reading()).toBe(0);
  });

  describe('while no shot runs', () => {
    it('measures what it reports, for whoever asks, as soon as a brew has opened its connection', async () => {
      const machine = await brewAt(stub);
      expect(machine.standing()).toBeUndefined();

      const end = await listenTo(machine, brew);
      await advance(1000);
      expect(machine.standing()).toEqual({
        pressure: 0,
        temperature: 93,
        water: { volume: 0, flow: 0 },
      });
      expect(brew.told).withContext('it tells the brew nothing').toEqual([]);

      end();
      // It rinses, which is no shot.
      stub.pressProgram(5);
      await advance(5000);
      expect(machine.standing().pressure).toBe(9);
      expect(reading()).toBe(0);
      expect(received()).toEqual([]);
    });

    it('measures nothing as long as its connection is away', async () => {
      const machine = await brewAt(stub);
      await listenTo(machine);
      await advance(1000);
      stub.dropSocket();
      expect(machine.standing()).toBeUndefined();

      stub.takeSockets();
      await advance(5000);
      expect(machine.standing().temperature).toBe(93);
    });
  });

  it('tells a shot with its program, then ten times a second what it measures', async () => {
    await listenTo(await brewAt(stub), brew);
    await advance(2000);
    expect(reading()).toBe(1);
    expect(brew.frames()).withContext('before the shot').toEqual([]);

    stub.pressProgram(2);
    await advance(10_000);
    expect(brew.heard()).toEqual(['P2 started']);
    expect(brew.frames()[0]).toEqual({
      pressure: 0.2,
      temperature: 93,
      water: { volume: 0, flow: 0 },
    });
    expect(brew.frames().at(-1)).toEqual({
      pressure: 9,
      temperature: 93,
      water: { volume: 19, flow: 2.5 },
    });
    expect(await readingsInASecond()).toBe(10);
    expect(received()).toEqual([]);
  });

  it('tells the end of the shot, and is read on until the brew ends as well', async () => {
    const end = await listenTo(await brewAt(stub), brew);
    stub.pressProgram(4);
    await advance(10_000);
    stub.endShot();
    await advance(1000);
    expect(brew.heard()).toEqual(['M started', 'ended']);
    expect(brew.frames().at(-1).pressure).toBe(0);
    expect(await readingsInASecond()).toBe(10);

    end();
    expect(await readingsInASecond()).toBe(0);
    expect(reading()).toBe(0);
  });

  it('tells a shot that runs already as one that begins now', async () => {
    const machine = await brewAt(stub);
    stub.pressProgram(3);
    await advance(5000);
    await listenTo(machine, brew);
    await advance(1000);
    expect(brew.heard()).toEqual(['P3 started']);
  });

  it('tells the next brew nothing of the shot that was told to stop and still shows, but the one after it', async () => {
    const machine = await brewAt(stub, {
      params: { selectedMode: LISTENING_AND_CONTROLLING },
    });
    const end = await listenTo(machine);
    stub.pressProgram(1);
    await advance(3000);
    const stopped = machine.stop('brewOver');
    end();
    await listenTo(machine, brew);
    expect(await settle(stopped)).toBe('confirmed');
    expect(brew.heard()).toEqual([]);

    stub.pressProgram(3);
    await advance(1000);
    expect(brew.heard()).toEqual(['P3 started']);
  });

  describe('by the brew after one that has lost it before the stop', () => {
    let machine: SanremoBrewMachine;

    /** The machine never hears of the stop, or by another way, and the next brew listens by then. */
    const loseItAfter = async (ms: number) => {
      await advance(ms);
      stub.dropSocket();
      await advance(100);
      const stopped = machine.stop('brewOver');
      await listenTo(machine, brew);
      await settle(stopped);
      brew.forget();
    };
    const comesBack = async () => {
      stub.takeSockets();
      await advance(5000);
      expect(stub.connected).toBeTrue();
    };

    describe('in the barista mode', () => {
      beforeEach(async () => {
        const params = { selectedMode: LISTENING_AND_CONTROLLING };
        machine = await brewAt(stub, { ...BARISTA, params });
        await listenTo(machine);
        stub.pressProgram(1);
        await loseItAfter(5000);
      });

      it('tells nothing of the shot that the machine still brews, but the one after it', async () => {
        await comesBack();
        expect(stub.brews).toBeTrue();
        expect(brew.heard()).toEqual([]);
        expect(brew.frames()).toEqual([]);

        stub.endShot();
        await advance(1000);
        stub.pressProgram(3);
        await advance(1000);
        expect(brew.heard()).toEqual(['P3 started']);
      });

      it('tells the one that somebody has started meanwhile, and reads it to its end', async () => {
        stub.pressProgram(2);
        await comesBack();
        expect(brew.heard()).toEqual(['P2 started']);
        // By then more has gone through than in the first one.
        await advance(20_000);
        expect(await readingsInASecond()).toBe(10);
        stub.endShot();
        await advance(1000);
        expect(brew.heard()).toEqual(['P2 started', 'ended']);
      });

      it('tells none as long as no volume shows, which the machine may clear at the end', async () => {
        stub.takeSockets();
        while (!stub.connected) {
          stub.pressProgram(1);
          await advance(20);
        }
        stub.endShot();
        await advance(2000);
        expect(brew.heard()).toEqual([]);
      });
    });

    it('tells the one that the app has started since, however little the first one has brewed', async () => {
      stub = new SanremoStub();
      machine = await brewAt(stub);
      await listenTo(machine);
      await machine.start();
      await loseItAfter(700);
      await machine.start();
      await advance(1000);
      await comesBack();
      expect(brew.heard()).toEqual(['P1 started']);
    });
  });

  it('tells each shot on one connection with its own program', async () => {
    await listenTo(await brewAt(stub), brew);
    for (const program of [1, 3] as const) {
      stub.pressProgram(program);
      await advance(5000);
      stub.endShot();
      await advance(1000);
    }
    expect(brew.heard()).toEqual([
      'P1 started',
      'ended',
      'P3 started',
      'ended',
    ]);
    expect(stub.connections).toBe(1);
  });

  it('serves the next brew on the same connection', async () => {
    const machine = await brewAt(stub);
    for (const program of [1, 3] as const) {
      const end = await listenTo(machine, brew);
      stub.pressProgram(program);
      await advance(5000);
      stub.endShot();
      await advance(1000);
      end();
    }
    expect(brew.heard()).toEqual([
      'P1 started',
      'ended',
      'P3 started',
      'ended',
    ]);
    expect(stub.connections).toBe(1);
  });

  for (const { where, options, paddle } of [
    { where: 'in the form', options: {}, paddle: ['a shot started', 'ended'] },
    { where: 'in the barista mode', options: BARISTA, paddle: [] },
  ]) {
    it(`takes ${paddle.length > 0 ? 'the paddle' : 'no paddle'} for a shot ${where}, and a rinse never`, async () => {
      await listenTo(await brewAt(stub, options), brew);
      stub.pressProgram(5);
      await advance(3000);
      stub.endShot();
      await advance(1000);
      expect(brew.heard()).withContext('with the rinse').toEqual([]);
      expect(brew.frames()).withContext('with the rinse').toEqual([]);

      stub.pressProgram(6);
      await advance(3000);
      stub.endShot();
      await advance(1000);
      expect(brew.heard()).toEqual(paddle);
      expect(brew.frames().length > 0).toBe(paddle.length > 0);
    });
  }

  for (const placeReports of [0, 1] as const) {
    it(`names no program for a place the app started, as ${placeReports} is what the machine reports`, async () => {
      const machine = await brewAt(
        new YoumodStub({ mode: SLOT_CONTROLLING, place: 12, placeReports }),
      );
      await listenTo(machine, brew);
      await machine.start();
      await advance(3000);
      expect(brew.heard()).toEqual(['a shot started']);
    });
  }

  describe('and asked for the shot that runs', () => {
    it('shows it with its program, and none while it stands', async () => {
      const machine = await brewAt(stub);
      await listenTo(machine);
      expect(machine.runningShot()).toBeUndefined();
      stub.pressProgram(4);
      await advance(1000);
      expect(machine.runningShot()).toEqual({ program: 'M' });
      stub.endShot();
      await advance(1000);
      expect(machine.runningShot()).toBeUndefined();
    });

    it('shows a rinse as one without a program', async () => {
      const machine = await brewAt(stub, BARISTA);
      await listenTo(machine);
      stub.pressProgram(5);
      await advance(1000);
      expect(machine.runningShot()).toEqual({ program: undefined });
    });

    it('names no program for a place the app started, whatever the machine reports', async () => {
      const machine = await brewAt(
        new YoumodStub({ mode: SLOT_CONTROLLING, place: 12, placeReports: 1 }),
      );
      await listenTo(machine);
      await machine.start();
      await advance(3000);
      expect(machine.runningShot()).toEqual({ program: undefined });
    });
  });

  describe('and asked whether its shot ends unseen', () => {
    let machine: SanremoBrewMachine;

    beforeEach(async () => {
      machine = await brewAt(stub, {
        params: { selectedMode: LISTENING_AND_CONTROLLING },
      });
      await listenTo(machine);
      stub.pressProgram(1);
      await advance(3000);
    });

    const loseIt = async () => {
      stub.dropSocket();
      await advance(100);
    };

    it('says so while its connection is away after a stop', async () => {
      const stopped = machine.stop('weightReached');
      expect(machine.endsUnseen()).withContext('seen').toBeFalse();
      await loseIt();
      expect(await settle(stopped)).toBe('connectionLost');
      expect(machine.endsUnseen()).toBeTrue();

      stub.takeSockets();
      await advance(1000);
      expect(stub.connected).toBeTrue();
      expect(machine.endsUnseen()).withContext('seen again').toBeFalse();
    });

    it('does not where nobody has told it to stop', async () => {
      await loseIt();
      expect(machine.endsUnseen()).toBeFalse();
    });

    it('does not once somebody has started another one', async () => {
      expect(await settle(machine.stop('weightReached'))).toBe('confirmed');
      stub.pressProgram(2);
      await advance(1000);
      await loseIt();
      expect(machine.endsUnseen()).toBeFalse();
    });
  });

  describe('by a brew that ended meanwhile', () => {
    it('is not read when the connection opens only then', async () => {
      const machine = await brewAt(stub);
      const end = listen(machine, brew);
      end();
      await advance(1000);
      expect(stub.connected)
        .withContext('for who opened the driver')
        .toBeTrue();
      stub.pressProgram(1);
      await advance(2000);
      expect(brew.heard()).toEqual([]);
      expect(reading()).toBe(0);
    });

    it('says nothing of a connection that fails only then', async () => {
      stub.dropSocket();
      const machine = await brewAt(stub);
      const end = listen(machine, brew);
      end();
      await advance(1000);
      expect(brew.heard()).toEqual([]);
    });

    it('tells nothing more once a report has ended it', async () => {
      const machine = await brewAt(stub);
      const end = listen(machine, brew);
      spyOn(brew, 'shotStarted').and.callFake(() => end());
      await advance(50);
      stub.pressProgram(1);
      await advance(3000);
      expect(brew.frames()).toEqual([]);
      expect(reading()).toBe(0);
    });
  });

  describe('twice', () => {
    it('belongs to the last one, which the end of the first leaves alone', async () => {
      const machine = await brewAt(stub);
      const first = brew;
      const endFirst = await listenTo(machine, brew);
      brew = new NotedBrew();
      await listenTo(machine, brew);
      expect(reading()).toBe(1);

      endFirst();
      stub.pressProgram(1);
      await advance(2000);
      expect(first.heard()).toEqual([]);
      expect(brew.heard()).toEqual(['P1 started']);
      expect(await readingsInASecond()).toBe(10);
    });

    it('is read once also when both came before the connection', async () => {
      const machine = await brewAt(stub);
      listen(machine);
      listen(machine, brew);
      await advance(1000);
      expect(reading()).toBe(1);
      expect(stub.connections).toBe(1);
    });
  });

  describe('by a brew that goes on after a pause', () => {
    it('is read on at once, and tells only the end of the shot', async () => {
      const machine = await brewAt(stub);
      stub.pressProgram(1);
      await advance(5000);
      await listenTo(machine, brew, { resumed: true });
      expect(await readingsInASecond()).toBe(10);
      expect(brew.heard()).toEqual([]);

      stub.endShot();
      await advance(1000);
      expect(brew.heard()).toEqual(['ended']);
    });

    it('is read on when the shot is over by then, and tells the next one', async () => {
      const machine = await brewAt(stub);
      await listenTo(machine, brew, { resumed: true });
      expect(await readingsInASecond()).toBe(10);
      expect(brew.heard()).toEqual([]);

      stub.pressProgram(2);
      await advance(1000);
      expect(brew.heard()).toEqual(['P2 started']);
    });
  });

  describe('while its connection is away', () => {
    let machine: SanremoBrewMachine;

    beforeEach(async () => {
      machine = await brewAt(stub);
      await listenTo(machine, brew);
      stub.pressProgram(1);
      await advance(5000);
      stub.dropSocket();
      await advance(1000);
    });

    it('tells so once, each time it breaks', async () => {
      await advance(1000);
      expect(brew.heard()).toEqual(['P1 started', 'lost']);

      stub.takeSockets();
      await advance(1000);
      expect(stub.connected).toBeTrue();
      stub.dropSocket();
      await advance(1000);
      expect(brew.heard()).toEqual(['P1 started', 'lost', 'lost']);
    });

    it('is read on with what it measures as soon as it is back', async () => {
      const { water } = brew.frames().at(-1);
      stub.takeSockets();
      await advance(1000);
      expect(brew.frames().at(-1).water.volume).toBeGreaterThan(water.volume);
      expect(await readingsInASecond()).toBe(10);
    });

    it('gives no reading', async () =>
      expect(await readingsInASecond()).toBe(0));

    it('tells the next brew no shot that it showed before', async () => {
      brew = new NotedBrew();
      await listenTo(machine, brew);
      await advance(3000);
      expect(brew.heard()).not.toContain('P1 started');

      stub.endShot();
      stub.takeSockets();
      await advance(3000);
      expect(stub.connected).toBeTrue();
      expect(brew.heard()).not.toContain('P1 started');
      expect(brew.frames()).toEqual([]);
    });

    it('is read once it is back also by a brew that the driver never answers', async () => {
      await jasmine.spyOnGlobalErrorsAsync(async (uncaught) => {
        const { connections } = stub;
        while (stub.connections === connections) {
          await advance(10);
        }
        brew = new NotedBrew();
        listen(machine, brew);
        await advance(1000);
        expect(uncaught)
          .withContext('as the attempt it waits for has failed')
          .toHaveBeenCalledTimes(1);
      });

      stub.takeSockets();
      await advance(4000);
      expect(brew.heard()).toEqual(['P1 started']);
      expect(await readingsInASecond()).toBe(10);
    });
  });

  describe('whose connection opens and brings nothing', () => {
    beforeEach(async () => {
      stub.silent = true;
      await listenTo(await brewAt(stub), brew);
    });

    it('tells so once, after four seconds', async () => {
      await advance(3900);
      expect(brew.heard()).toEqual([]);
      await advance(200);
      expect(brew.heard()).toEqual(['lost']);
      await advance(10_000);
      expect(brew.heard()).toEqual(['lost']);
    });

    it('tells so also when it breaks before that', async () => {
      await advance(1000);
      stub.dropSocket();
      await advance(9000);
      expect(brew.heard()).toEqual(['lost']);
    });

    it('is heard as ever when it speaks after all', async () => {
      await advance(5000);
      stub.silent = false;
      stub.pressProgram(1);
      await advance(1000);
      stub.dropSocket();
      await advance(1000);
      expect(brew.heard()).toEqual(['lost', 'P1 started', 'lost']);
    });
  });

  describe('when its connection does not open', () => {
    beforeEach(async () => {
      stub.dropSocket();
      await listenTo(await brewAt(stub), brew);
    });

    it('tells so', () => expect(brew.heard()).toEqual(['unreachable']));

    it('is read once the connection opens later', async () => {
      stub.takeSockets();
      await advance(1000);
      stub.pressProgram(1);
      await advance(1000);
      expect(brew.heard()).toContain('P1 started');
      expect(await readingsInASecond()).toBe(10);
    });
  });
});
