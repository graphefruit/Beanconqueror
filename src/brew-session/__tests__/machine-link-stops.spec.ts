import type { PreparationDevice } from '../../classes/preparationDevice/preparationDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import {
  advance,
  pendingTimers,
  useFakeClock,
} from '../../test-utils/fake-clock';
import type { ChosenAtMachine } from '../brew-session';
import { MachineLink } from '../machine-link';
import type { BrewMachine, MachineStopResult } from '../machines/brew-machine';
import { Move2BrewMachine } from '../machines/move2';
import { SanremoBrewMachine } from '../machines/sanremo';
import type { BrewAtItsEnd } from '../rules/machine-stop-rules';
import { asksBrew, notedInto, type ToldOfMachine } from './told-of-machine';

const { SANREMO_YOU, MOVE2 } = PreparationDeviceType;

/** Nothing of it lets a rule stop the machine by itself. */
const BREW: BrewAtItsEnd = {
  weights: [],
  heardFor: 0,
  minFlow: 0.1,
  hasTarget: true,
  bar: 0,
};

/**
 * What a brew remembers of the stops it has sent to its machine. What the parts do with
 * one is in their own specs.
 */
describe('The stops that a machine was sent', () => {
  let type: PreparationDeviceType;
  let isThere: boolean;
  let awaitsShot: boolean;
  let hasWeighed: boolean;
  let cup: number;
  /** Whether a machine that reports its shots shows one. */
  let shows: boolean;
  let startWaits: boolean;
  let told: ToldOfMachine;
  let logged: string[];
  /** What the machine was told, in turn. */
  let toMachine: unknown[][];
  let answers: ((result: MachineStopResult) => void)[];
  let link: MachineLink;

  useFakeClock();

  beforeEach(() => {
    type = SANREMO_YOU;
    isThere = true;
    awaitsShot = false;
    hasWeighed = false;
    cup = 0;
    shows = true;
    startWaits = false;
    told = [];
    logged = [];
    toMachine = [];
    answers = [];
    [SanremoBrewMachine, Move2BrewMachine].forEach(({ prototype }) =>
      standIn(prototype),
    );
    spyOn(SanremoBrewMachine.prototype, 'runningShot').and.callFake(() =>
      shows ? {} : undefined,
    );
    spyOn(SanremoBrewMachine.prototype, 'startWaits').and.callFake(
      () => startWaits,
    );
    spyOn(SanremoBrewMachine.prototype, 'finalWeight').and.callFake((grams) =>
      toMachine.push(['finalWeight', grams]),
    );
    link = new MachineLink(
      asksBrew({
        connection: () => ({
          type,
          connected: true,
          driver: isThere ? ({} as PreparationDevice) : undefined,
          lag: () => 1,
        }),
        choice: () => ({ type, params: {} }) as ChosenAtMachine,
        awaitsShot: () => awaitsShot,
        hasWeighed: () => hasWeighed,
        cup: () => cup,
        log: (line) => logged.push(line),
      }),
      notedInto(told),
    );
  });

  afterEach(() => link.dispose());

  function standIn(machine: BrewMachine): void {
    spyOn(machine, 'start').and.resolveTo();
    spyOn(machine, 'listen').and.returnValue(() => undefined);
    spyOn(machine, 'stop').and.callFake((cause) => {
      toMachine.push(['stop', cause]);
      return new Promise((resolve) => answers.push(resolve));
    });
  }

  const begin = () => {
    link.prepareStart('button');
    link.begin();
  };
  /** The brew stops, by hand if nothing else is said, and goes on. */
  const goOn = () => {
    link.leave();
    link.resume();
  };
  const answer = async (result: MachineStopResult) => {
    answers.pop()(result);
    await advance(0);
  };

  describe('at a weight', () => {
    it('go out once in a brew, whatever is weighed after that', () => {
      begin();
      expect(link.mayStopAt(36)).toBeTrue();

      link.stopAt(36);
      expect(toMachine).toEqual([['stop', 'weightReached']]);
      expect([36, 40].map((grams) => link.mayStopAt(grams))).toEqual([
        false,
        false,
      ]);
    });

    it('are none of the next brew, with a reset before it or without', () => {
      begin();
      link.stopAt(36);
      goOn();
      begin();
      expect(link.mayStopAt(30)).toBeTrue();

      link.stopAt(36);
      link.forget();
      expect(link.mayStopAt(30)).toBeTrue();
    });

    it('go out in a brew that goes on where none has before', () => {
      begin();
      shows = false;
      goOn();

      expect(link.mayStopAt(36)).toBeTrue();
    });

    describe('go out again in a brew that goes on', () => {
      beforeEach(begin);

      it('only while a machine that reports its shots shows one', async () => {
        link.stopAt(36);
        await answer('confirmed');
        goOn();

        shows = false;
        expect(link.mayStopAt(36)).toBeFalse();
        // It has not taken the stop, or somebody has started another one.
        shows = true;
        expect(link.mayStopAt(36)).toBeTrue();
      });

      it('and not while such a machine has not answered the one before', async () => {
        link.stopAt(36);
        goOn();
        expect(link.mayStopAt(36)).toBeFalse();

        await answer('failed');
        expect(link.mayStopAt(36)).toBeTrue();
      });

      it('at a higher weight only where nobody knows whether the machine brews', async () => {
        type = MOVE2;
        link.stopAt(30);
        await answer('sent');
        goOn();

        expect(link.mayStopAt(30)).toBeFalse();
        expect(link.mayStopAt(36)).toBeTrue();
      });

      for (const [name, stop] of [
        ['after "Done"', () => link.brewStopped('button', BREW)],
        [
          'after one that it has not taken',
          async () => {
            link.stopAt(30);
            await answer('failed');
          },
        ],
      ] as const) {
        it(`at any weight to such a machine ${name}`, async () => {
          type = MOVE2;
          await stop();
          goOn();

          expect(link.mayStopAt(30)).toBeTrue();
        });
      }
    });
  });

  it('are asked of no weight while the shot is still to come', () => {
    begin();
    expect(link.shotIsToCome()).toBeFalse();

    awaitsShot = true;
    expect(link.shotIsToCome()).toBeTrue();

    awaitsShot = false;
    startWaits = true;
    expect(link.shotIsToCome()).toBeTrue();

    // One that does not hold a start back, and none.
    type = MOVE2;
    isThere = false;
    expect(link.shotIsToCome()).toBeFalse();
    isThere = true;
    expect(link.shotIsToCome()).toBeFalse();
  });

  describe('with the end of a brew', () => {
    it('say that it is over, unless the machine has ended it itself', () => {
      begin();
      link.brewStopped('machineEnded', BREW);
      expect(toMachine).toEqual([]);

      link.brewStopped('button', BREW);
      expect(toMachine).toEqual([['stop', 'brewOver']]);
    });

    it('are none where there is no machine', () => {
      isThere = false;
      begin();
      link.brewStopped('button', BREW);

      expect(toMachine).toEqual([]);
    });
  });

  describe('are answered', () => {
    const tookNothing: Readonly<Record<MachineStopResult, boolean>> = {
      confirmed: false,
      sent: false,
      aborted: false,
      failed: true,
      notConnected: true,
      connectionLost: true,
      notRunning: true,
    };
    for (const [result, isTold] of Object.entries(tookNothing)) {
      it(`with "${result}", so that the brew knows whether they have ended its shot`, async () => {
        begin();
        link.stopAt(36);
        await answer(result as MachineStopResult);

        expect(told).toEqual(isTold ? [['stopTookNothing']] : []);
        expect(logged.at(-1)).toBe(
          `Stop of the machine, weightReached: ${result}`,
        );
      });
    }

    const later: Readonly<Record<string, () => void>> = {
      'to the next brew, which was stopped as well by then': () => {
        link.forget();
        begin();
        link.stopAt(36);
      },
      'once the brew is left': () => link.dispose(),
    };
    for (const [name, does] of Object.entries(later)) {
      it(`without a word ${name}`, async () => {
        begin();
        link.stopAt(36);
        does();
        answers.shift()('failed');
        await advance(0);

        expect(told).toEqual([]);
      });
    }

    it('to the brew they were for alone, so the next one goes by the answer to its own', async () => {
      begin();
      link.stopAt(36);
      link.forget();
      begin();
      link.stopAt(36);
      goOn();
      // That of the first brew, of which nobody knows yet whether the second one has got its stop.
      answers.shift()('failed');
      await advance(0);
      expect(link.mayStopAt(36)).toBeFalse();

      await answer('failed');
      expect(link.mayStopAt(36)).toBeTrue();
      expect(told).toEqual([['stopTookNothing']]);
    });
  });

  describe('are followed by what is in the cup', () => {
    const CUP = ['finalWeight', 38.1];
    /** The weight that has stopped the brew is recorded only after its end. */
    const end = async (...how: Parameters<MachineLink['brewStopped']>) => {
      cup = 36.2;
      link.brewStopped(...how);
      cup = 38.1;
      expect(toMachine).not.toContain(CUP);
      await advance(0);
    };

    beforeEach(() => {
      hasWeighed = true;
      begin();
    });

    it('after "Done"', async () => {
      await end('button', BREW);
      expect(toMachine).toEqual([['stop', 'brewOver'], CUP]);
    });

    for (const cause of ['weightReached', 'flowEnded'] as const) {
      it(`after one at the weight, though the brew ends only then ("${cause}")`, async () => {
        link.stopAt(36);
        await end(cause, BREW);

        expect(toMachine).toEqual([['stop', 'weightReached'], CUP]);
      });
    }

    it('but not where the machine has ended the shot itself', async () => {
      await end('machineEnded', BREW);
      expect(toMachine).toEqual([]);
    });

    it('nor where no scale has weighed it', async () => {
      hasWeighed = false;
      await end('button', BREW);

      expect(toMachine).toEqual([['stop', 'brewOver']]);
    });

    it('nor once the brew is left, after which nothing runs', async () => {
      link.brewStopped('button', BREW);
      link.dispose();
      expect(pendingTimers()).toEqual([]);

      await advance(0);
      expect(toMachine).toEqual([['stop', 'brewOver']]);
    });

    it('nor for a machine that does not want to know', async () => {
      type = MOVE2;
      await end('button', BREW);

      expect(toMachine).toEqual([['stop', 'brewOver']]);
    });
  });
});
