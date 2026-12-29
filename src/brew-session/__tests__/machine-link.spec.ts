import { signal, type WritableSignal } from '@angular/core';

import type { PreparationDevice } from '../../classes/preparationDevice/preparationDevice';
import type { SanremoShotData } from '../../classes/preparationDevice/sanremo/sanremoShotData';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import {
  advance,
  pendingTimers,
  useFakeClock,
} from '../../test-utils/fake-clock';
import { BARISTA_SERIES, BREW_FORM, type BrewMode } from '../brew-modes';
import type { ChosenAtMachine, MachineConnection } from '../brew-session';
import { MachineLink } from '../machine-link';
import { NotedBrew } from '../machines/__tests__/noted-brew';
import type { BrewMachine, MachineListener } from '../machines/brew-machine';
import { Move2BrewMachine, type Move2Driver } from '../machines/move2';
import { SanremoBrewMachine, type SanremoDriver } from '../machines/sanremo';
import { XeniaBrewMachine } from '../machines/xenia';
import type { StartAtMachine, StartCause } from '../rules/start-rules';
import { asksBrew, notedInto } from './told-of-machine';

const { SANREMO_YOU, METICULOUS, XENIA, MOVE2, GAGGIUINO } =
  PreparationDeviceType;
const { LISTENING, PROFILE_P1_CONTROLLING } = SanremoYOUMode;

describe('The link of a brew to its machine', () => {
  let connection: WritableSignal<MachineConnection | undefined>;
  let chosen: WritableSignal<ChosenAtMachine | undefined>;
  /** That of the form, until a test makes it that of the barista mode. */
  let mode: BrewMode;
  /** What the machine was told and what was logged and noticed, in turn. */
  let happened: string[];
  /** The brew as it listens, one for each time it began to. */
  let brews: NotedBrew[];
  let link: MachineLink;

  useFakeClock();

  beforeEach(() => {
    connection = signal(undefined);
    chosen = signal(undefined);
    mode = { ...BREW_FORM };
    happened = [];
    brews = [];
    noteListening(Move2BrewMachine.prototype);
    noteListening(SanremoBrewMachine.prototype);
    link = new MachineLink(
      asksBrew({
        connection,
        choice: chosen,
        mode,
        log: (line) => happened.push(line),
      }),
      {
        ...notedInto([]),
        frame: (_machine, frame) => brews.at(-1).frame(frame),
        notice: (key) => brews.at(-1).notice(key),
      },
    );
  });

  function noteListening(machine: BrewMachine): void {
    const { value: listen } = Object.getOwnPropertyDescriptor(
      machine,
      'listen',
    ) as TypedPropertyDescriptor<BrewMachine['listen']>;
    spyOn(machine, 'listen').and.callFake(function (
      this: BrewMachine,
      listener: MachineListener,
      resumed: boolean,
    ) {
      happened.push(resumed ? 'listens on' : 'listens');
      brews.push(new NotedBrew());
      return listen.call(this, listener, resumed);
    });
  }

  // The clock fails when anything goes on after it.
  afterEach(() => link.dispose());

  /** Connects a machine for a brew that has chosen this at it. */
  const connect = (
    type: PreparationDeviceType,
    driver: object = {},
    params: object = {},
  ) => {
    connection.set({
      type,
      connected: true,
      driver: driver as PreparationDevice,
      lag: () => 1,
    });
    chosen.set({ type, params } as ChosenAtMachine);
  };

  /** Of a Move 2 or a Sanremo YOU: takes each start. */
  const startShot = () => {
    happened.push('start');
    return Promise.resolve();
  };

  describe('of a Move 2', () => {
    let bar: number;
    let celsius: number;
    let inReach: boolean;

    beforeEach(() => {
      bar = 8.7;
      celsius = 93;
      setInReach(true);
    });

    /** Its driver keeps the values from before a loss, and goes on trying by itself. */
    function setInReach(reached: boolean): void {
      inReach = reached;
      connection.update((now) => now && { ...now, connected: reached });
    }

    const driver: Partial<Move2Driver> = {
      startShot: () =>
        inReach ? startShot() : Promise.reject(new Error('no answer')),
      getPressure: () => bar,
      getTemperature: () => celsius,
    };

    const begin = async () => {
      link.prepareStart('button');
      link.begin();
      await advance(300);
    };
    const pressures = () =>
      brews
        .at(-1)
        .frames()
        .map((one) => one.pressure);
    const temperatures = () =>
      brews
        .at(-1)
        .frames()
        .map((one) => one.temperature);

    it('starts it and hears its values', async () => {
      connect(MOVE2, driver);
      await begin();

      expect(happened).toEqual([
        'Brew begun, start sent to its machine: true',
        'listens',
        'start',
      ]);
      expect(pressures()).toEqual([8.7, 8.7, 8.7]);
      expect(temperatures()).toEqual([93, 93, 93]);
      expect(brews[0].news()).toEqual([]);
    });

    it('hears nothing of one out of reach, and that it did not start', async () => {
      connect(MOVE2, driver);
      setInReach(false);
      await begin();

      expect(brews[0].told).toEqual([
        [0, 'notice', 'PREPARATION_DEVICE.SHOT_START_FAILED'],
      ]);
      expect(happened.at(-1)).toBe('The shot did not start: Error: no answer');
    });

    it('hears one that comes into reach during the brew', async () => {
      connect(MOVE2, driver);
      setInReach(false);
      await begin();
      [bar, celsius] = [2.1, 91];
      setInReach(true);
      await advance(200);

      expect(pressures()).toEqual([2.1, 2.1]);
      expect(temperatures()).toEqual([91, 91]);
    });

    it('hears nothing while it is out of reach', async () => {
      connect(MOVE2, driver);
      await begin();
      setInReach(false);
      await advance(1000);
      expect(pressures()).toEqual([8.7, 8.7, 8.7]);

      [bar, celsius] = [6, 80];
      setInReach(true);
      await advance(100);

      expect(pressures()).toEqual([8.7, 8.7, 8.7, 6]);
      // The water of the shot cools the boiler, so the first temperature counts.
      expect(temperatures()).toEqual([93, 93, 93, 93]);
    });
  });

  it('names the machine to the rules with what is chosen at it, anew with each change', () => {
    expect(link.chosen()).toBeUndefined();

    connect(MOVE2, {}, { stopAtWeight: 36 });
    expect(link.chosen()).toEqual({
      type: MOVE2,
      choice: { stopAtWeight: 36 },
    });

    connection.set(undefined);
    expect(link.chosen()).toBeUndefined();
  });

  describe('has a part for it', () => {
    it('that stays as long as the driver is the same, also while that is out of reach', () => {
      connect(MOVE2);
      const first = link.part();
      connection.update((now) => ({ ...now, connected: false }));
      expect(link.part()).toBe(first);

      connect(MOVE2);
      const second = link.part();
      expect(second.type).toBe(MOVE2);
      expect(second).not.toBe(first);
    });

    it('until the choice goes, which another method takes away first', () => {
      connect(MOVE2);
      expect(link.part()).toBeDefined();

      chosen.set(undefined);
      expect(connection().driver).toBeDefined();
      expect(link.part()).toBeUndefined();
    });

    it('but none for one that has not answered, or whose shots are only imported', () => {
      expect(link.part()).toBeUndefined();

      connect(MOVE2);
      connection.update((now) => ({ ...now, driver: undefined }));
      expect(link.part()).toBeUndefined();

      connect(GAGGIUINO);
      expect(link.part()).toBeUndefined();
    });
  });

  describe('at the start of a brew', () => {
    /** A Sanremo YOU that stands; its shots begin at it or by the app. */
    const sanremo = (): Partial<SanremoDriver> => ({
      connectToSocket: () => Promise.resolve(true),
      hasStatus: () => true,
      getShotReference: () => ({ kind: 'unknown' }),
      getActualShotData: () =>
        ({ groupStatus: 0, statusPhase: 0 }) as SanremoShotData,
      holdWeightStop: () => {
        happened.push('holds the weight');
        return () => happened.push('holds it no more');
      },
      startShot,
    });

    const cases: {
      name: string;
      cause: StartCause;
      connects?: () => void;
      start: StartAtMachine;
      then: string[];
    }[] = [
      {
        name: 'sends the start after a tap, and listens before',
        cause: 'button',
        connects: () =>
          connect(SANREMO_YOU, sanremo(), {
            selectedMode: PROFILE_P1_CONTROLLING,
          }),
        start: 'sent',
        // YOUmod has to hear by then who stops the shot.
        then: ['listens', 'holds the weight', 'start'],
      },
      {
        name: 'waits after a tap for a shot that begins at the machine',
        cause: 'button',
        connects: () =>
          connect(SANREMO_YOU, sanremo(), { selectedMode: LISTENING }),
        start: 'awaited',
        then: ['listens', 'holds the weight'],
      },
      {
        name: 'only listens after the button of the scale, as the shot may run by then',
        cause: 'scaleButton',
        connects: () =>
          connect(SANREMO_YOU, sanremo(), {
            selectedMode: PROFILE_P1_CONTROLLING,
          }),
        start: 'none',
        then: ['listens', 'holds the weight'],
      },
      {
        name: 'does nothing after a tap without a machine',
        cause: 'button',
        start: 'none',
        then: [],
      },
    ];
    for (const { name, cause, connects, start, then } of cases) {
      it(name, () => {
        connects?.();

        expect(link.prepareStart(cause)).toBe(start);
        // Scale and sensors come first.
        expect(happened).toEqual([]);

        link.begin();
        expect(happened).toEqual(
          connects
            ? [
                `Brew begun, start sent to its machine: ${start === 'sent'}`,
                ...then,
              ]
            : [],
        );
      });
    }

    it('goes on listening in the barista mode, where the shot has begun the brew', () => {
      Object.assign(mode, BARISTA_SERIES);
      connect(SANREMO_YOU, sanremo(), {
        selectedMode: SanremoYOUMode.LISTENING_AND_CONTROLLING,
      });
      link.listenBetweenShots();
      const { listening } = link;
      happened.length = 0;

      expect(link.prepareStart('machine')).toBe('none');
      link.begin();

      expect(happened).toEqual([
        'Brew begun, start sent to its machine: false',
      ]);
      expect(link.listening).toBe(listening);
    });
  });

  describe('listens', () => {
    const driver: Partial<Move2Driver> = {
      startShot,
      getPressure: () => 9,
      getTemperature: () => 93,
    };
    const framesOf = () => brews.map((brew) => brew.frames().length);

    beforeEach(() => connect(MOVE2, driver));

    it('until the brew leaves the machine, and nothing runs after that', async () => {
      link.begin();
      await advance(300);
      link.leave();
      expect(pendingTimers()).toEqual([]);

      await advance(1000);
      expect(framesOf()).toEqual([3]);
      expect(link.listening).toBeUndefined();
    });

    it('once, however often it begins to', async () => {
      link.begin();
      await advance(200);
      link.resume();
      expect(pendingTimers().length).toBe(1);
      await advance(300);

      expect(framesOf()).toEqual([2, 3]);
      expect(happened.slice(1)).toEqual(['listens', 'listens on']);
    });

    it('under a name of its own each time, for what has waited meanwhile', () => {
      expect(link.listening).toBeUndefined();
      link.begin();
      const first = link.listening;
      expect(first).toBeDefined();
      expect(link.listening).toBe(first);

      link.begin();
      expect(link.listening).toBeDefined();
      expect(link.listening).not.toBe(first);
    });

    it('to the machine that is connected by now', async () => {
      link.begin();
      connect(MOVE2, { ...driver, getPressure: () => 4 });
      link.begin();
      await advance(100);

      expect(brews.map((brew) => brew.frames())).toEqual([
        [],
        [{ pressure: 4, temperature: 93 }],
      ]);
    });

    it('between two shots only in the barista mode', () => {
      link.listenBetweenShots();
      expect(link.listening).toBeUndefined();

      Object.assign(mode, BARISTA_SERIES);
      link.listenBetweenShots();
      expect(link.listening).toBeDefined();
    });

    it('to nothing any more once the brew is left, and starts nothing, whatever was under way', async () => {
      Object.assign(mode, BARISTA_SERIES);
      link.listenBetweenShots();
      link.prepareStart('button');
      link.dispose();
      link.begin();
      link.listenBetweenShots();
      Object.assign(mode, BREW_FORM);
      link.resume();
      await advance(1000);

      expect(happened).toEqual(['listens']);
      expect(framesOf()).toEqual([0]);
      expect(pendingTimers()).toEqual([]);
    });
  });

  describe('tells of the first drip', () => {
    it('with its second, and logs a script that did not run', async () => {
      const xenia: BrewMachine = XeniaBrewMachine.prototype;
      const told = spyOn(xenia, 'firstDrip');
      connect(XENIA);
      told.and.resolveTo();
      link.firstDrip(7);
      await advance(0);
      expect(told).toHaveBeenCalledOnceWith(7);
      expect(happened).toEqual([]);

      told.and.rejectWith('no answer');
      link.firstDrip(8);
      await advance(0);
      expect(happened).toEqual([
        'The machine did not take the first drip: no answer',
      ]);
    });

    it('nobody where no machine has a script for it', () => {
      link.firstDrip(7);
      connect(METICULOUS);
      link.firstDrip(7);

      expect(happened).toEqual([]);
    });
  });
});
