import {
  SanremoStub,
  START_P1,
  startOf,
  STOP_P1,
  STOP_P1_OVER_HTTP,
  stopOf,
} from '../../__tests__/machine-stubs';
import {
  ESCAPE,
  teaDoses,
  WEIGHT_STOP,
  YoumodStub,
} from '../../__tests__/youmod-stub';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { advance, settle } from '../../../test-utils/fake-clock';
import type { MachineStopResult } from '../brew-machine';
import type { SanremoBrewMachine } from '../sanremo';
import { NotedBrew } from './noted-brew';
import { useSanremo } from './use-sanremo';

const {
  LISTENING,
  LISTENING_AND_CONTROLLING,
  PROFILE_P1_CONTROLLING,
  PROFILE_P2_CONTROLLING,
  PROFILE_P3_CONTROLLING,
  MANUAL_CONTROLLING,
  SLOT_CONTROLLING,
} = SanremoYOUMode;
const TEXT = 'PREPARATION_DEVICE.TYPE_SANREMO_YOU';
const NOT_STARTED = 'PREPARATION_DEVICE.SHOT_START_FAILED';
const SENT_AGAIN = `${TEXT}.STOP_IGNORED_RESENT`;
const NOT_CONFIRMED = `${TEXT}.STOP_NOT_CONFIRMED`;
const SHOT_ENDED = `${TEXT}.SHOT_ENDED`;
const STOP_SENT = `${TEXT}.STOP_SENT`;

/** What a brew sends its Sanremo YOU, and what it is told of it. */
describe('SanremoBrewMachine, told', () => {
  const { brewAt, listenTo, giveBack, received, beside } = useSanremo();

  let brew: NotedBrew;

  beforeEach(() => (brew = new NotedBrew()));

  describe('to start', () => {
    for (const [mode, button] of [
      [PROFILE_P1_CONTROLLING, 'p1'],
      [PROFILE_P2_CONTROLLING, 'p2'],
      [PROFILE_P3_CONTROLLING, 'p3'],
      [MANUAL_CONTROLLING, 'man'],
    ] as const) {
      it(`starts ${button} for ${mode}`, async () => {
        const machine = await brewAt(new SanremoStub({ mode }));
        await machine.start();
        expect(received()).toEqual([startOf(button)]);
      });
    }

    it('starts a place of YOUmod, which counts them from 0', async () => {
      const machine = await brewAt(
        new YoumodStub({ mode: SLOT_CONTROLLING, place: 12 }),
      );
      await machine.start();
      expect(received()).toEqual(teaDoses(ESCAPE, 2, 11));
    });

    for (const mode of [LISTENING, LISTENING_AND_CONTROLLING, undefined]) {
      it(`leaves the start to the machine with the mode ${mode}`, async () => {
        const machine = await brewAt(new SanremoStub(), {
          params: { selectedMode: mode },
        });
        await machine.start();
        expect(received()).toEqual([]);
      });
    }

    it('starts nothing for a brew that has chosen nothing yet', async () => {
      const machine = await brewAt(new SanremoStub(), {
        choice: () => undefined,
      });
      await machine.start();
      expect(received()).toEqual([]);
    });

    it('starts what is chosen by then', async () => {
      const params = { selectedMode: PROFILE_P1_CONTROLLING };
      const machine = await brewAt(new SanremoStub(), { params });
      params.selectedMode = PROFILE_P3_CONTROLLING;
      await machine.start();
      expect(received()).toEqual([startOf('p3')]);
    });

    it('tells the user and who asked for it when it does not get through', async () => {
      const stub = new SanremoStub();
      const machine = await brewAt(stub);
      await listenTo(machine, brew);
      stub.unreachable = true;
      await expectAsync(machine.start()).toBeRejected();
      expect(brew.heard()).toEqual([NOT_STARTED]);
      expect(beside()).toEqual([]);
      expect(received()).toEqual([]);
    });

    it('tells it also when the brew has ended meanwhile', async () => {
      const stub = new SanremoStub();
      const machine = await brewAt(stub);
      const end = await listenTo(machine, brew);
      stub.answersAfter = 1000;
      stub.unreachable = true;
      const started = machine.start();
      end();
      await expectAsync(settle(started)).toBeRejected();
      expect(brew.heard()).toEqual([NOT_STARTED]);
    });

    it('tells the user that a machine without YOUmod has no places', async () => {
      const machine = await brewAt(
        new SanremoStub({ mode: SLOT_CONTROLLING, place: 12 }),
      );
      await listenTo(machine, brew);
      await expectAsync(machine.start()).toBeRejected();
      expect(brew.heard()).toEqual([NOT_STARTED]);
    });

    it('tells the user also when nobody has listened yet', async () => {
      const stub = new SanremoStub();
      const machine = await brewAt(stub);
      stub.unreachable = true;
      await expectAsync(machine.start()).toBeRejected();
      expect(beside()).toEqual([NOT_STARTED]);
    });
  });

  describe('to stop', () => {
    let stub: SanremoStub;
    let machine: SanremoBrewMachine;
    let endListening: () => void;

    /** A shot of the brew runs for three seconds. */
    const brewing = async (at: SanremoStub = new SanremoStub()) => {
      stub = at;
      machine = await brewAt(stub);
      endListening = await listenTo(machine, brew);
      await machine.start();
      await advance(3500);
      // Of interest is what comes now.
      brew.forget();
    };
    /** What it got after the start. */
    const stops = () => received().slice(1);

    it('stops the shot that runs, and says so when its weight was reached', async () => {
      await brewing();
      expect(await settle(machine.stop('weightReached'))).toBe('confirmed');
      expect(stops()).toEqual([STOP_P1]);
      expect(brew.heard()).toEqual(['ended', SHOT_ENDED]);
    });

    it('says nothing of a stop that ends the brew', async () => {
      await brewing();
      expect(await settle(machine.stop('brewOver'))).toBe('confirmed');
      expect(stops()).toEqual([STOP_P1]);
      expect(brew.heard()).toEqual(['ended']);
    });

    it('stops a shot started at the machine by its own number', async () => {
      stub = new SanremoStub();
      machine = await brewAt(stub, {
        params: { selectedMode: LISTENING_AND_CONTROLLING },
      });
      await listenTo(machine, brew);
      stub.pressProgram(3);
      await advance(3000);
      expect(await settle(machine.stop('weightReached'))).toBe('confirmed');
      expect(received()).toEqual([stopOf(3)]);
    });

    it('is sent again when the machine brews on, but only once', async () => {
      await brewing();
      stub.ignoresStops = true;
      expect(await settle(machine.stop('weightReached'))).toBe('failed');
      await advance(10_000);
      expect(stops()).toEqual([STOP_P1, STOP_P1]);
      expect(brew.heard()).toEqual([SENT_AGAIN, NOT_CONFIRMED]);
    });

    it('takes another way to YOUmod the second time', async () => {
      await brewing(new YoumodStub());
      stub.ignoresStops = true;
      expect(await settle(machine.stop('weightReached'))).toBe('failed');
      expect(stops()).toEqual([STOP_P1, ...teaDoses(WEIGHT_STOP)]);
      expect(brew.heard()).toEqual([SENT_AGAIN, NOT_CONFIRMED]);
    });

    it('is confirmed also when only the second one is taken', async () => {
      await brewing();
      stub.ignoresStops = true;
      const result = machine.stop('weightReached');
      await advance(2000);
      stub.ignoresStops = false;
      expect(await settle(result)).toBe('confirmed');
      expect(stops()).toEqual([STOP_P1, STOP_P1]);
      expect(brew.heard()).toEqual([SENT_AGAIN, 'ended', SHOT_ENDED]);
    });

    it('tells the brew that asked what became of it, also when that listens no more', async () => {
      await brewing();
      stub.ignoresStops = true;
      const result = machine.stop('brewOver');
      endListening();
      const next = new NotedBrew();
      await listenTo(machine, next);
      expect(await settle(result)).toBe('failed');
      expect(brew.heard()).toEqual([SENT_AGAIN, NOT_CONFIRMED]);
      expect(next.heard()).withContext('while it may still stop').toEqual([]);
      await advance(200);
      expect(next.heard()).toEqual(['P1 started']);
      expect(beside()).toEqual([]);
    });

    it('tells who listened last also of a stop after the end, as of a brew that was resumed', async () => {
      await brewing();
      endListening();
      stub.ignoresStops = true;
      expect(await settle(machine.stop('brewOver'))).toBe('failed');
      expect(brew.heard()).toEqual([SENT_AGAIN, NOT_CONFIRMED]);
      expect(beside()).toEqual([]);
    });

    for (const [cause, heard] of [
      ['weightReached', [STOP_SENT]],
      ['ranDry', [STOP_SENT]],
      ['brewOver', []],
    ] as const) {
      it(`goes over HTTP without a socket, where nothing confirms it ("${cause}")`, async () => {
        await brewing();
        stub.dropSocket();
        expect(await settle(machine.stop(cause))).toBe('sent');
        expect(stops()).toEqual([STOP_P1_OVER_HTTP]);
        expect(brew.all('notice')).toEqual(heard);
      });
    }

    it('stays unconfirmed when the connection breaks right after it', async () => {
      await brewing();
      const result = machine.stop('weightReached');
      await advance(200);
      stub.dropSocket();
      expect(await settle(result)).toBe('connectionLost');
      expect(brew.heard()).toContain(NOT_CONFIRMED);
    });

    describe('while the connection of a shot started at the machine is away', () => {
      beforeEach(async () => {
        stub = new SanremoStub();
        machine = await brewAt(stub, {
          params: { selectedMode: LISTENING_AND_CONTROLLING },
        });
        await listenTo(machine, brew);
        stub.pressProgram(4);
        await advance(3000);
        stub.dropSocket();
      });

      it('waits for it', async () => {
        const result = machine.stop('weightReached');
        await advance(2000);
        expect(received()).toEqual([]);
        stub.takeSockets();
        expect(await settle(result)).toBe('confirmed');
        expect(received()).toEqual([stopOf(4)]);
      });

      it('gives up after five seconds', async () => {
        expect(await settle(machine.stop('weightReached'))).toBe(
          'notConnected',
        );
        expect(received()).toEqual([]);
        expect(brew.heard()).toContain(NOT_CONFIRMED);
      });

      it('is dropped without a word when the brew is left', async () => {
        const result = machine.stop('weightReached');
        await advance(1000);
        giveBack();
        expect(await settle(result)).toBe('aborted');
        expect(received()).toEqual([]);
        expect(brew.heard()).not.toContain(NOT_CONFIRMED);
      });
    });

    it('is not sent to a machine that nobody has listened to, and says so', async () => {
      machine = await brewAt(new SanremoStub());
      expect(await machine.stop('brewOver')).toBe('notConnected');
      expect(received()).toEqual([]);
      expect(beside()).toEqual([NOT_CONFIRMED]);
    });

    describe('while it stands, which would start it', () => {
      const expectNothing = async (
        answer: MachineStopResult = 'notRunning',
      ) => {
        brew.forget();
        const { length } = received();
        for (const cause of ['weightReached', 'brewOver'] as const) {
          expect(await settle(machine.stop(cause))).toBe(answer);
        }
        await advance(5000);
        expect(received().length).toBe(length);
        expect(brew.heard()).toEqual([]);
      };

      it('sends nothing before the shot', async () => {
        machine = await brewAt(new SanremoStub());
        await listenTo(machine, brew);
        await advance(500);
        await expectNothing();
      });

      it('sends nothing once the shot has ended by itself', async () => {
        await brewing();
        stub.endShot();
        await advance(500);
        await expectNothing();
      });

      it('sends nothing after its own stop, and says what became of that', async () => {
        await brewing();
        await settle(machine.stop('weightReached'));
        await expectNothing('confirmed');
      });

      it('sends nothing into a rinse', async () => {
        const rinsing = new SanremoStub();
        machine = await brewAt(rinsing);
        await listenTo(machine, brew);
        rinsing.pressProgram(5);
        await advance(500);
        await expectNothing();
      });

      it('sends nothing for a brew that only records, though its shot runs', async () => {
        const recorded = new SanremoStub({ mode: LISTENING });
        machine = await brewAt(recorded);
        await listenTo(machine, brew);
        recorded.pressProgram(1);
        await advance(500);
        await expectNothing();
      });
    });

    it('is sent once when it is asked for twice', async () => {
      await brewing();
      const results = [machine.stop('weightReached'), machine.stop('brewOver')];
      expect(await settle(Promise.all(results))).toEqual([
        'confirmed',
        'confirmed',
      ]);
      expect(stops()).toEqual([STOP_P1]);
      expect(brew.heard()).toEqual(['ended', SHOT_ENDED]);
    });
  });

  describe('the weight of the cup', () => {
    const CUP_OF_36_2 = teaDoses(ESCAPE, 13, 4, ESCAPE, 14, 63);

    const afterTheStop = async (stub: SanremoStub) => {
      const machine = await brewAt(stub);
      await listenTo(machine, brew);
      await machine.start();
      await advance(3000);
      await settle(machine.stop('weightReached'));
      machine.finalWeight(36.2);
      await advance(5000);
    };

    it('hands it to YOUmod after a stop of the app', async () => {
      await afterTheStop(new YoumodStub());
      expect(received()).toEqual([START_P1, STOP_P1, ...CUP_OF_36_2]);
    });

    it('keeps it from its own firmware, which would take it for hot water', async () => {
      await afterTheStop(new SanremoStub());
      expect(received()).toEqual([START_P1, STOP_P1]);
    });

    it('keeps that of a brew that only records from YOUmod, which would take it for the shot before', async () => {
      const params = { selectedMode: PROFILE_P1_CONTROLLING };
      const machine = await brewAt(new YoumodStub(), { params });
      await listenTo(machine, brew);
      await machine.start();
      await advance(3000);
      await settle(machine.stop('brewOver'));
      params.selectedMode = LISTENING;
      machine.finalWeight(36.2);
      await advance(5000);
      expect(received()).toEqual([START_P1, STOP_P1]);
    });

    it('keeps it from YOUmod when the program ended by itself', async () => {
      const stub = new YoumodStub();
      const machine = await brewAt(stub);
      await listenTo(machine, brew);
      await machine.start();
      await advance(3000);
      stub.endShot();
      await advance(1000);
      machine.finalWeight(36.2);
      await advance(5000);
      expect(received()).toEqual([START_P1]);
    });
  });
});
