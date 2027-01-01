import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { NO_SUPPLIERS } from '../../../test-utils/no-suppliers';
import { MachineChoice } from '../machine-capabilities';
import {
  countsFromTap,
  countsFromZero,
  scaleButtonStarts,
  ShotStart,
  shotStart,
  StandingTime,
  startAtMachine,
  StartInput,
  StartTriggers,
  startTriggers,
  TimeAtStart,
  timeAtStart,
} from '../start-rules';

const { NONE, SANREMO_YOU, METICULOUS, XENIA, MOVE2, GAGGIUINO, GAGGIMATE } =
  PreparationDeviceType;

describe('start rules', () => {
  describe('shotStart', () => {
    const cases: readonly [
      name: string,
      type: PreparationDeviceType,
      choice: MachineChoice,
      expected: ShotStart,
    ][] = [
      [
        'P1 of a Sanremo YOU',
        SANREMO_YOU,
        { selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING },
        'app',
      ],
      [
        'the manual program of a Sanremo YOU',
        SANREMO_YOU,
        { selectedMode: SanremoYOUMode.MANUAL_CONTROLLING },
        'app',
      ],
      [
        'a place of a Sanremo YOU',
        SANREMO_YOU,
        { selectedMode: SanremoYOUMode.SLOT_CONTROLLING },
        'app',
      ],
      [
        'a Sanremo YOU that is only recorded',
        SANREMO_YOU,
        { selectedMode: SanremoYOUMode.LISTENING },
        'machine',
      ],
      [
        'a Sanremo YOU in the barista mode',
        SANREMO_YOU,
        { selectedMode: SanremoYOUMode.LISTENING_AND_CONTROLLING },
        'machine',
      ],
      ['a Sanremo YOU without a mode', SANREMO_YOU, {}, 'machine'],
      [
        'a Meticulous with a profile',
        METICULOUS,
        { chosenProfileId: 'evening' },
        'app',
      ],
      [
        'a Meticulous without a profile',
        METICULOUS,
        { chosenProfileId: '' },
        'machine',
      ],
      ['a Xenia with a start script', XENIA, { scriptStartId: 1 }, 'app'],
      ['a Xenia without a start script', XENIA, { scriptStartId: 0 }, 'unseen'],
      ['a Move 2', MOVE2, {}, 'app'],
      ['a GaggiMate', GAGGIMATE, {}, 'unseen'],
      ['a Gaggiuino', GAGGIUINO, {}, 'unseen'],
      ['a method without a machine', NONE, {}, 'unseen'],
    ];

    for (const [name, type, choice, expected] of cases) {
      it(`is "${expected}" for ${name}`, () => {
        expect(shotStart({ type, choice })).toBe(expected);
      });
    }

    it('is "unseen" while no machine is connected', () => {
      expect(shotStart(undefined)).toBe('unseen');
    });
  });

  describe('startAtMachine', () => {
    it('sends a start or waits for the shot only with a tap', () => {
      for (const tap of ['button', 'startNow'] as const) {
        expect(startAtMachine(tap, 'app')).toBe('sent');
        expect(startAtMachine(tap, 'machine')).toBe('awaited');
        expect(startAtMachine(tap, 'unseen')).toBe('none');
      }
    });

    for (const cause of [
      'scaleWeight',
      'scaleButton',
      'pressure',
      'temperature',
      'machine',
    ] as const) {
      it(`does neither with a start by ${cause}`, () => {
        for (const shot of ['app', 'machine', 'unseen'] as const) {
          expect(startAtMachine(cause, shot)).toBe('none');
        }
      });
    }
  });

  describe('startTriggers', () => {
    const ALL: StartInput = {
      machine: undefined,
      machineAway: false,
      looksForMachine: false,
      barista: false,
      espresso: true,
      devices: { scale: true, pressureSensor: true, thermometer: true },
      settings: {
        bluetooth_scale_listening_threshold_active: true,
        pressure_threshold_active: true,
        temperature_threshold_active: true,
      },
    };
    const NOTHING: StartTriggers = {
      machine: false,
      scaleWeight: false,
      pressure: false,
      temperature: false,
    };

    it('lets every device with its setting start a shot the app does not see', () => {
      expect(startTriggers(ALL)).toEqual({
        machine: false,
        scaleWeight: true,
        pressure: true,
        temperature: true,
      });
    });

    it('leaves a shot the app starts to its button alone', () => {
      const machine = { type: MOVE2, choice: {} };
      expect(startTriggers({ ...ALL, machine })).toEqual(NOTHING);
    });

    it('takes only the report of a machine that tells of its shot', () => {
      const machine = {
        type: SANREMO_YOU,
        choice: { selectedMode: SanremoYOUMode.LISTENING },
      };
      expect(startTriggers({ ...ALL, machine })).toEqual({
        ...NOTHING,
        machine: true,
      });
    });

    it('takes neither pressure nor temperature beside a Xenia, which tells its own but not of its shot', () => {
      const machine = { type: XENIA, choice: { scriptStartId: 0 } };
      expect(startTriggers({ ...ALL, machine })).toEqual({
        machine: false,
        scaleWeight: true,
        pressure: false,
        temperature: false,
      });
    });

    it('takes each device in the place of a machine that is away, and its report once it comes', () => {
      const choice = { selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING };
      const away = { ...ALL, machineAway: true };
      const all = { scaleWeight: true, pressure: true, temperature: true };
      expect(
        startTriggers({ ...away, machine: { type: SANREMO_YOU, choice } }),
      ).toEqual({ ...all, machine: false });
      expect(
        startTriggers({ ...away, machine: { type: XENIA, choice: {} } }),
      ).toEqual({ ...all, machine: false });
      expect(
        startTriggers({ ...away, machine: { type: METICULOUS, choice: {} } }),
      ).toEqual({ ...all, machine: true });
    });

    it('takes both beside a machine whose shots are only imported', () => {
      const machine = { type: GAGGIMATE, choice: {} };
      const { pressure, temperature } = startTriggers({ ...ALL, machine });
      expect([pressure, temperature]).toEqual([true, true]);
    });

    it('lets no device start a shot of the barista mode', () => {
      expect(startTriggers({ ...ALL, barista: true })).toEqual(NOTHING);
    });

    it('starts nothing by a device while the machine is looked for, as nobody knows what it can do', () => {
      expect(startTriggers({ ...ALL, looksForMachine: true })).toEqual(NOTHING);
    });

    it('takes the pressure for espresso only', () => {
      expect(startTriggers({ ...ALL, espresso: false })).toEqual({
        machine: false,
        scaleWeight: true,
        pressure: false,
        temperature: true,
      });
    });

    it('needs the device', () => {
      const devices = {
        scale: false,
        pressureSensor: false,
        thermometer: false,
      };
      expect(startTriggers({ ...ALL, devices })).toEqual(NOTHING);
    });

    it('needs the setting, also of an installation that never stored it', () => {
      expect(
        startTriggers({
          ...ALL,
          settings: {
            bluetooth_scale_listening_threshold_active: false,
            pressure_threshold_active: false,
            temperature_threshold_active: false,
          },
        }),
      ).toEqual(NOTHING);
      expect(
        startTriggers({ ...ALL, settings: {} as StartInput['settings'] }),
      ).toEqual(NOTHING);
    });
  });

  describe('scaleButtonStarts', () => {
    const FORM = { espresso: true, barista: false };
    const BARISTA = { espresso: true, barista: true };

    for (const [name, weight, kind, expected] of [
      ['starts the clock of a brew that the scale weighs', 'scale', FORM, true],
      [
        'does nothing beside a Meticulous, which weighs',
        'machine',
        FORM,
        false,
      ],
      ['does nothing in the barista mode', 'scale', BARISTA, false],
      ['is no button of the brew where nothing weighs it', null, FORM, false],
    ] as const) {
      it(name, () => {
        expect(scaleButtonStarts({ weight, kind })).toBe(expected);
      });
    }
  });

  describe('timeAtStart', () => {
    const OF_LAST_BREW: StandingTime = {
      seconds: 25,
      stored: false,
      measured: false,
      entered: false,
      suppliers: { ...NO_SUPPLIERS, machine: null },
    };
    const recorders = (
      [
        ['only the clock', {}, 'goesOn'],
        ['a scale', { weight: 'scale' }, 'lockedByDevice'],
        ['a pressure sensor', { pressure: 'pressureSensor' }, 'lockedByDevice'],
        [
          'a machine beside a thermometer',
          { pressure: 'machine', temperature: 'thermometer' },
          'lockedByDevice',
        ],
        [
          'a scale beside a Sanremo YOU',
          { machine: SANREMO_YOU, weight: 'scale', pressure: 'machine' },
          'lockedByDevice',
        ],
        [
          'a Meticulous',
          { machine: METICULOUS, weight: 'machine', pressure: 'machine' },
          'lockedByMachine',
        ],
        [
          'a Sanremo YOU',
          { machine: SANREMO_YOU, pressure: 'machine', water: 'machine' },
          'lockedByMachine',
        ],
        [
          'a Xenia, which reports no shot,',
          { machine: XENIA, pressure: 'machine', temperature: 'machine' },
          'goesOn',
        ],
        [
          'a Move 2, which reports none either,',
          { machine: MOVE2, pressure: 'machine', temperature: 'machine' },
          'goesOn',
        ],
      ] as const satisfies readonly (readonly [
        name: string,
        by: Partial<StandingTime['suppliers']>,
        own: TimeAtStart,
      ])[]
    ).map(([name, by, own]) => ({
      name,
      own,
      recorder: {
        suppliers: { ...OF_LAST_BREW.suppliers, ...by },
      },
    }));

    for (const { name, recorder, own } of recorders) {
      it(`is "${own}" for a time of this brew that ${name} records`, () => {
        for (const origin of ['stored', 'measured', 'entered'] as const) {
          expect(timeAtStart({ ...OF_LAST_BREW, ...recorder, [origin]: true }))
            .withContext(origin)
            .toBe(own);
        }
      });
    }

    it('gives up a time of the last brew, whoever records this one', () => {
      for (const { name, recorder } of recorders) {
        expect(timeAtStart({ ...OF_LAST_BREW, ...recorder }))
          .withContext(name)
          .toBe('makesWay');
      }
    });

    it('starts without a time at once, whoever records the brew', () => {
      for (const { name, recorder } of recorders) {
        for (const seconds of [0, undefined]) {
          expect(
            timeAtStart({
              ...OF_LAST_BREW,
              ...recorder,
              measured: true,
              seconds,
            }),
          )
            .withContext(name)
            .toBe('goesOn');
        }
      }
    });
  });

  describe('countsFromZero', () => {
    for (const [name, event] of [
      ['the report of its machine', { by: 'machine', waitedFor: 'machine' }],
      [
        'a start by hand in that wait',
        { by: 'startNow', waitedFor: 'machine' },
      ],
    ] as const) {
      it(`has the time of a brew begin with ${name}`, () => {
        expect(countsFromZero({ kind: 'started', ...event })).toBeTrue();
      });
    }

    for (const [name, event] of [
      ['whose machine is out of reach', { by: 'button', waitedFor: 'machine' }],
      [
        'that waited for the first weight',
        { by: 'startNow', waitedFor: 'scale' },
      ],
      ['of a series, whose clock was reset before', { by: 'machine' }],
    ] as const) {
      it(`leaves the time of a brew ${name}`, () => {
        expect(countsFromZero({ kind: 'started', ...event })).toBeFalse();
      });
    }

    it('has it begin anew as a machine reports its shot in the brew, but not as that goes on', () => {
      expect(countsFromZero({ kind: 'countsAnew' })).toBeTrue();
      expect(countsFromZero({ kind: 'resumed' })).toBeFalse();
    });
  });

  describe('countsFromTap', () => {
    const STARTED_BY_THE_APP = { barista: false, waits: false, toCome: false };

    it('lets a brew run on from the tap whose shot may have begun unseen', () => {
      expect(countsFromTap(STARTED_BY_THE_APP)).toBeTrue();
    });

    for (const [name, shot] of [
      ['that the brew waits for', { waits: true }],
      ['that the machine has announced', { toCome: true }],
      ['of the barista mode', { barista: true }],
    ] as const) {
      it(`leaves the begin to a shot ${name}`, () => {
        expect(countsFromTap({ ...STARTED_BY_THE_APP, ...shot })).toBeFalse();
      });
    }
  });
});
