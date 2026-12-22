import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { MachineChoice } from '../machine-capabilities';
import {
  ShotStart,
  shotStart,
  StartInput,
  startLockedBy,
  StartTriggers,
  startTriggers,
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

  describe('startTriggers', () => {
    const ALL: StartInput = {
      shot: 'unseen',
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
      weight: false,
      pressure: false,
      temperature: false,
    };

    it('lets every device with its setting start a shot the app does not see', () => {
      expect(startTriggers(ALL)).toEqual({
        machine: false,
        weight: true,
        pressure: true,
        temperature: true,
      });
    });

    it('leaves a shot the app starts to its button alone', () => {
      expect(startTriggers({ ...ALL, shot: 'app' })).toEqual(NOTHING);
    });

    it('takes only the report of a machine that tells of its shot', () => {
      expect(startTriggers({ ...ALL, shot: 'machine' })).toEqual({
        ...NOTHING,
        machine: true,
      });
    });

    it('lets no device start a shot of the barista mode', () => {
      expect(startTriggers({ ...ALL, barista: true })).toEqual(NOTHING);
    });

    it('takes the pressure for espresso only', () => {
      expect(startTriggers({ ...ALL, espresso: false })).toEqual({
        machine: false,
        weight: true,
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

  describe('startLockedBy', () => {
    const STANDING = { seconds: 25, device: false, machine: undefined };

    it('goes on from the time of a brew that only the clock counts', () => {
      expect(startLockedBy(STANDING)).toBeUndefined();
      expect(startLockedBy({ ...STANDING, machine: MOVE2 })).toBeUndefined();
    });

    it('asks to reset it first with a device or a Meticulous', () => {
      expect(startLockedBy({ ...STANDING, device: true })).toBe('device');
      expect(startLockedBy({ ...STANDING, machine: METICULOUS })).toBe(
        'machine',
      );
      expect(
        startLockedBy({ ...STANDING, device: true, machine: METICULOUS }),
      ).toBe('device');
    });

    it('starts a brew without a time at once', () => {
      for (const seconds of [0, undefined]) {
        expect(
          startLockedBy({ seconds, device: true, machine: METICULOUS }),
        ).toBeUndefined();
      }
    });
  });
});
