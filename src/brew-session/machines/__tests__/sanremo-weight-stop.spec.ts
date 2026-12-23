import { SanremoStub, START_P1 } from '../../__tests__/machine-stubs';
import {
  HOLDS_NO_TARGET,
  HOLDS_TARGET,
  teaDoses,
  YoumodStub,
} from '../../__tests__/youmod-stub';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ISanremoYOUParams } from '../../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import type { StopProgram } from '../../../stores/preparations/stop-weight-rules';
import { advance } from '../../../test-utils/fake-clock';
import type { WeightStopTarget } from '../brew-machine';
import { BARISTA, useSanremo } from './use-sanremo';

const {
  LISTENING,
  LISTENING_AND_CONTROLLING,
  PROFILE_P1_CONTROLLING,
  PROFILE_P2_CONTROLLING,
  SLOT_CONTROLLING,
} = SanremoYOUMode;
const LAGS = { P1: 0.1, P2: 0.2, P3: 0.3, M: 0.4, single: 1.2 };
const lag = (program: StopProgram) => LAGS[program];
const [HOLD] = teaDoses(HOLDS_TARGET);
const [LET_GO] = teaDoses(HOLDS_NO_TARGET);

/** The weight at which a brew stops its Sanremo YOU, and what YOUmod is told of it. */
describe('SanremoBrewMachine, stopped at a weight', () => {
  const { brewAt, listen, listenTo, giveBack, received } = useSanremo();

  describe('that holds for the whole brew', () => {
    const cases: readonly [
      name: string,
      params: Partial<ISanremoYOUParams>,
      target: WeightStopTarget | null,
    ][] = [
      [
        'of the program it chose, with the lag of that',
        { selectedMode: PROFILE_P2_CONTROLLING, stopAtWeight: 36 },
        { program: 'P2', grams: 36, lag: 0.2, ahead: true },
      ],
      [
        'of a place, which counts as the program of a machine without any',
        { selectedMode: SLOT_CONTROLLING, slot: 12, stopAtWeight: 36 },
        { program: 'single', grams: 36, lag: 1.2, ahead: true },
      ],
      [
        'that is still being typed',
        {
          selectedMode: PROFILE_P1_CONTROLLING,
          stopAtWeight: '36.5' as unknown as number,
        },
        { program: 'P1', grams: 36.5, lag: 0.1, ahead: true },
      ],
      [
        'of 0 g, which is none',
        { selectedMode: PROFILE_P1_CONTROLLING, stopAtWeight: 0 },
        null,
      ],
      [
        'of a brew that only records, which is none',
        { selectedMode: LISTENING, stopAtWeight: 36 },
        null,
      ],
    ];
    for (const [name, params, target] of cases) {
      it(`is the one ${name}`, async () => {
        const machine = await brewAt(new SanremoStub(), { params, lag });
        expect(machine.weightStop()).toEqual(target);
      });
    }

    it('is none before the brew has chosen anything', async () => {
      const machine = await brewAt(new SanremoStub(), {
        choice: () => undefined,
      });
      expect(machine.weightStop()).toBeNull();
    });

    it('follows what is chosen, also whatever program runs', async () => {
      const params = { stopAtWeight: 36 };
      const stub = new SanremoStub();
      const machine = await brewAt(stub, { params, lag });
      await listenTo(machine);
      stub.pressProgram(3);
      await advance(1000);
      expect(machine.weightStop()).toEqual({
        program: 'P1',
        grams: 36,
        lag: 0.1,
        ahead: true,
      });
      params.stopAtWeight = 30;
      expect(machine.weightStop().grams).toBe(30);
    });
  });

  describe('of its own for each program', () => {
    const params = {
      selectedMode: LISTENING_AND_CONTROLLING,
      stopAtWeightP1: 30,
      stopAtWeightP2: 32,
      stopAtWeightP3: 0,
      stopAtWeightM: 36,
    };
    it('is that of the program that runs, and only while it does', async () => {
      const stub = new SanremoStub();
      const machine = await brewAt(stub, { ...BARISTA, params, lag });
      await listenTo(machine);
      const targets: Record<number, WeightStopTarget | null> = {};
      for (const program of [1, 2, 3, 4] as const) {
        expect(machine.weightStop()).withContext('while it stands').toBeNull();
        stub.pressProgram(program);
        await advance(1000);
        targets[program] = machine.weightStop();
        stub.endShot();
        await advance(1000);
      }
      expect(targets).toEqual({
        1: { program: 'P1', grams: 30, lag: 0.1, ahead: true },
        2: { program: 'P2', grams: 32, lag: 0.2, ahead: true },
        3: null,
        4: { program: 'M', grams: 36, lag: 0.4, ahead: true },
      });
    });

    it('is none for a place, though the machine reports a program that has one', async () => {
      const stub = new YoumodStub({
        mode: SLOT_CONTROLLING,
        place: 12,
        placeReports: 1,
      });
      const machine = await brewAt(stub, {
        ...BARISTA,
        params: { stopAtWeightP1: 36 },
      });
      await listenTo(machine);
      await machine.start();
      await advance(2000);
      expect(machine.weightStop()).toBeNull();
    });
  });

  describe('is told to YOUmod', () => {
    it('every eight seconds while the machine stands, until the brew ends', async () => {
      const machine = await brewAt(new YoumodStub({ stopAtWeight: 36 }));
      const end = await listenTo(machine);
      await advance(20_000);
      expect(received()).toEqual([HOLD, HOLD, HOLD]);

      end();
      await advance(20_000);
      expect(received()).toEqual([HOLD, HOLD, HOLD, LET_GO]);
    });

    it('before the shot, and not while it runs', async () => {
      const machine = await brewAt(new YoumodStub({ stopAtWeight: 36 }));
      await listenTo(machine);
      await advance(1000);
      await machine.start();
      await advance(20_000);
      expect(received()).toEqual([HOLD, START_P1]);
    });

    it('only as long as there is a scale', async () => {
      let scale = true;
      const machine = await brewAt(new YoumodStub({ stopAtWeight: 36 }), {
        scaleConnected: () => scale,
      });
      await listenTo(machine);
      await advance(2000);
      scale = false;
      await advance(20_000);
      expect(received()).toEqual([HOLD, LET_GO]);
    });

    it('anew for the next brew, which takes the machine over', async () => {
      const machine = await brewAt(new YoumodStub({ stopAtWeight: 36 }));
      await listenTo(machine);
      await advance(2000);
      await listenTo(machine);
      await advance(2000);
      expect(received()).toEqual([HOLD, LET_GO, HOLD]);
    });

    it('no more when the driver is given back with the end of the brew', async () => {
      const machine = await brewAt(new YoumodStub({ stopAtWeight: 36 }));
      const end = await listenTo(machine);
      await advance(2000);
      end();
      giveBack();
      await advance(1000);
      expect(received()).toEqual([HOLD, LET_GO]);
    });

    it('not when the brew has ended before the connection opened', async () => {
      const machine = await brewAt(new YoumodStub({ stopAtWeight: 36 }));
      listen(machine)();
      await advance(20_000);
      expect(received()).toEqual([]);
    });

    const NO_WEIGHTS = { stopAtWeightP1: 0, stopAtWeightP2: 0 };
    const cases: readonly [
      name: string,
      brew: Parameters<typeof brewAt>[1],
      told: readonly string[],
    ][] = [
      ['not without a weight', { params: { stopAtWeight: 0 } }, []],
      [
        'not by a brew that only records',
        { params: { selectedMode: LISTENING } },
        [],
      ],
      [
        'not by a brew that has chosen nothing yet',
        { choice: () => undefined },
        [],
      ],
      [
        'as soon as one of the programs has a weight of its own',
        { ...BARISTA, params: { ...NO_WEIGHTS, stopAtWeightP2: 40 } },
        [HOLD],
      ],
      [
        'not while none of the programs has one',
        { ...BARISTA, params: NO_WEIGHTS },
        [],
      ],
    ];
    for (const [name, brew, told] of cases) {
      it(name, async () => {
        const machine = await brewAt(
          new YoumodStub({ stopAtWeight: 36 }),
          brew,
        );
        await listenTo(machine);
        await advance(5000);
        expect(received()).toEqual(told);
      });
    }
  });
});
