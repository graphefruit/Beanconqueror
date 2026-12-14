import {
  SanremoApiError,
  SanremoApiErrorCode,
  SanremoScheduler,
} from '../../../classes/preparationDevice/sanremo/sanremo-api';
import {
  careLock,
  careState,
  changedSetpoints,
  clockText,
  daysText,
  firmwareOf,
  firmwareState,
  freeWindow,
  goesAway,
  machineReport,
  readIncomplete,
  readsAgain,
  sameWindow,
  sanremoParts,
  sanremoTelemetry,
  scheduleWindows,
  setpointOutcome,
  setpointsRead,
  suggestedFirmware,
  windowOutcome,
} from '../sanremo-machine-rules';

const NAMES = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

const WINDOW = {
  onHour: 6,
  onMinute: 45,
  offHour: 9,
  offMinute: 30,
  days: 31,
  after: 'eco' as const,
};

describe('sanremo machine rules', () => {
  describe('firmware', () => {
    it('is the standard one until the user chose custom', () => {
      expect(firmwareOf(undefined)).toBe('standard');
      expect(firmwareOf({})).toBe('standard');
      expect(firmwareOf({ firmware: 'other' })).toBe('standard');
      expect(firmwareOf({ firmware: 'custom' })).toBe('custom');
    });

    it('shows the custom parts only once the machine reported YOUmod', () => {
      expect(firmwareState('standard', true)).toBe('standard');
      expect(firmwareState('custom', false)).toBe('notDetected');
      expect(firmwareState('custom', true)).toBe('detected');
    });

    it('suggests custom when the machine sends YOUmod values', () => {
      expect(suggestedFirmware(true)).toBe('custom');
      expect(suggestedFirmware(false)).toBe('standard');
    });
  });

  describe('reach', () => {
    it('keeps every part of the standard firmware in view, greyed out while the machine is away', () => {
      expect(sanremoParts('standard', 'read')).toEqual({
        temperatures: 'open',
        schedule: 'open',
        profiles: 'hidden',
        care: 'hidden',
      });
      expect(sanremoParts('standard', 'reading')).toEqual({
        temperatures: 'locked',
        schedule: 'open',
        profiles: 'hidden',
        care: 'hidden',
      });
      expect(sanremoParts('standard', 'away')).toEqual({
        temperatures: 'locked',
        schedule: 'locked',
        profiles: 'hidden',
        care: 'hidden',
      });
    });

    it('shows the profiles of custom at once and care greyed out until YOUmod reported', () => {
      expect(sanremoParts('notDetected', 'away')).toEqual({
        temperatures: 'locked',
        schedule: 'locked',
        profiles: 'open',
        care: 'locked',
      });
      expect(sanremoParts('detected', 'read')).toEqual({
        temperatures: 'open',
        schedule: 'open',
        profiles: 'open',
        care: 'open',
      });
    });

    it('locks care while the machine is away, even after YOUmod reported', () => {
      expect(sanremoParts('detected', 'away').care).toBe('locked');
      expect(sanremoParts('detected', 'reading').care).toBe('open');
    });

    it('names the machine being away before YOUmod as the reason care waits', () => {
      expect(careLock('notDetected', 'away')).toBe('SANREMO_MACHINE_AWAY');
      expect(careLock('detected', 'away')).toBe('SANREMO_MACHINE_AWAY');
      expect(careLock('notDetected', 'read')).toBe(
        'SANREMO_MACHINE_CARE_NOT_DETECTED',
      );
      expect(careLock('notDetected', 'reading')).toBe(
        'SANREMO_MACHINE_CARE_NOT_DETECTED',
      );
      expect(careLock('detected', 'read')).toBe('');
    });

    it('takes what was read as gone once the socket drops', () => {
      expect(goesAway('read', true)).toBeTrue();
      expect(goesAway('read', false)).toBeFalse();
      expect(goesAway('reading', true)).toBeFalse();
      expect(goesAway('away', true)).toBeFalse();
    });

    it('reads again when the machine was away or left something out, never while reading', () => {
      expect(readsAgain('away', false)).toBeTrue();
      expect(readsAgain('read', true)).toBeTrue();
      expect(readsAgain('read', false)).toBeFalse();
      expect(readsAgain('reading', true)).toBeFalse();
    });

    it('counts a missing setpoint or an unreadable scheduler as incomplete', () => {
      expect(readIncomplete({ group: 87, steam: 0.9 }, false)).toBeTrue();
      expect(
        readIncomplete({ coffee: 93, group: 87, steam: 0.9 }, true),
      ).toBeTrue();
      expect(
        readIncomplete({ coffee: 93, group: 87, steam: 0.9 }, false),
      ).toBeFalse();
      // Nothing read yet is not a gap: the machine is being asked or away.
      expect(readIncomplete(undefined, false)).toBeFalse();
    });
  });

  describe('telemetry', () => {
    it('reads the state of a socket frame and nothing before it', () => {
      expect(sanremoTelemetry(undefined)).toBeUndefined();
      expect(
        sanremoTelemetry({
          status: 1,
          alarms: 2,
          warnings: 0,
          tempBoilerCoffe: 86,
          tempBolierServices: 116.5,
          pumpServicesPress: 80,
          groupStatus: 0,
          statusPhase: 0,
        }),
      ).toEqual({
        status: 1,
        alarms: 2,
        warnings: 0,
        coffeeCelsius: 86,
        steamCelsius: 116.5,
        steamBar: 0.8,
        brewing: false,
      });
    });

    it('leaves the steam boiler unknown when a frame does not carry it', () => {
      const telemetry = sanremoTelemetry({ status: 1, tempBoilerCoffe: 93 });
      expect(telemetry?.steamCelsius).toBeUndefined();
      expect(telemetry?.steamBar).toBeUndefined();
    });

    it('counts a running phase without a program as brewing', () => {
      expect(
        sanremoTelemetry({ status: 1, groupStatus: 0, statusPhase: 3 })
          ?.brewing,
      ).toBeTrue();
      expect(
        sanremoTelemetry({ status: 1, groupStatus: 2, statusPhase: 0 })
          ?.brewing,
      ).toBeTrue();
    });

    it('counts a phase that is not a number as no shot, as the device does', () => {
      expect(
        sanremoTelemetry({ status: 1, groupStatus: 0, statusPhase: Infinity })
          ?.brewing,
      ).toBeFalse();
    });

    it('names alarms first, as an alert, and warnings as a status', () => {
      expect(machineReport(undefined)).toBeUndefined();
      expect(
        machineReport({
          status: 1,
          alarms: 0,
          warnings: 0,
          coffeeCelsius: 0,
          steamCelsius: 0,
          brewing: false,
        }),
      ).toBeUndefined();
      expect(
        machineReport({
          status: 1,
          alarms: 0x02,
          warnings: 0x100,
          coffeeCelsius: 0,
          steamCelsius: 0,
          brewing: false,
        }),
      ).toEqual({
        alarm: true,
        keys: [
          'PREPARATION_DEVICE.SANREMO_YOU_ALARM.TANK_EMPTY',
          'PREPARATION_DEVICE.SANREMO_YOU_WARNING.LOW_BOILER_LEVEL',
        ],
      });
      expect(
        machineReport({
          status: 1,
          alarms: 0,
          warnings: 0x01,
          coffeeCelsius: 0,
          steamCelsius: 0,
          brewing: false,
        })?.alarm,
      ).toBeFalse();
    });
  });

  describe('care', () => {
    const on = {
      status: 1,
      alarms: 0,
      warnings: 0,
      coffeeCelsius: 93,
      steamCelsius: 130,
      brewing: false,
    };

    it('runs only when the machine is on and no shot runs', () => {
      expect(careState(on)).toBe('ready');
      expect(careState({ ...on, brewing: true })).toBe('brewing');
      expect(careState({ ...on, status: 2 })).toBe('standby');
      expect(careState({ ...on, status: 0 })).toBe('standby');
      expect(careState(undefined)).toBe('unknown');
    });
  });

  describe('setpoints', () => {
    const before = { coffee: 93, group: 92, steam: 1.5 };

    it('sends only what changed', () => {
      expect(changedSetpoints(before, before)).toEqual([]);
      expect(
        changedSetpoints(before, { coffee: 94, group: 92, steam: 1.2 }),
      ).toEqual(['coffee', 'steam']);
      expect(
        changedSetpoints({ group: 92 }, { coffee: 94, group: 93 }),
      ).toEqual(['group']);
    });

    it('keeps each value the machine gave and calls it away only when it answered nothing', () => {
      const ok = (value: number): PromiseSettledResult<number> => ({
        status: 'fulfilled',
        value,
      });
      const failed = (
        code: 'UNREACHABLE' | 'REJECTED' | 'HTTP_STATUS' | 'BAD_ANSWER',
      ): PromiseSettledResult<number> => ({
        status: 'rejected',
        reason: new SanremoApiError(code),
      });

      expect(
        setpointsRead({
          coffee: failed('REJECTED'),
          group: ok(87),
          steam: ok(0.9),
        }),
      ).toEqual({ reach: 'read', values: { group: 87, steam: 0.9 } });
      // A Sanremo refusing every value with {"result":false} is still an answer.
      expect(
        setpointsRead({
          coffee: failed('REJECTED'),
          group: failed('HTTP_STATUS'),
          steam: failed('UNREACHABLE'),
        }),
      ).toEqual({ reach: 'read', values: {} });
      // Another device at the address answers, but not as a Sanremo.
      expect(
        setpointsRead({
          coffee: failed('HTTP_STATUS'),
          group: failed('BAD_ANSWER'),
          steam: failed('BAD_ANSWER'),
        }),
      ).toEqual({ reach: 'away', values: {} });
      expect(
        setpointsRead({
          coffee: failed('UNREACHABLE'),
          group: failed('UNREACHABLE'),
          steam: { status: 'rejected', reason: new Error('socket') },
        }),
      ).toEqual({ reach: 'away', values: {} });
    });

    it('tells a value read back as sent from one the machine holds otherwise', () => {
      const read = (value: number) => ({
        status: 'fulfilled' as const,
        value,
      });
      const failed = (code: SanremoApiErrorCode) => ({
        status: 'rejected' as const,
        reason: new SanremoApiError(code),
      });
      expect(setpointOutcome(93.5, read(93.5))).toBe('accepted');
      expect(setpointOutcome(93.5, read(93.54))).toBe('accepted');
      expect(setpointOutcome(93.5, read(93))).toBe('differs');
      // Taken, but the read after it was refused.
      expect(setpointOutcome(93.5, failed('REJECTED'))).toBe('unconfirmed');
      // Taken, but the read after it did not get through.
      expect(setpointOutcome(93.5, failed('UNREACHABLE'))).toBe('unverified');
      expect(setpointOutcome(93.5, failed('HTTP_STATUS'))).toBe('unverified');
      expect(setpointOutcome(93.5, failed('BAD_ANSWER'))).toBe('unverified');
    });
  });

  describe('schedule', () => {
    it('writes a time with two digits', () => {
      expect(clockText(6, 5)).toBe('06:05');
      expect(clockText(12, 30)).toBe('12:30');
    });

    it('joins three days or more in a row with a dash', () => {
      expect(daysText(31, NAMES)).toBe('Mo–Fr');
      expect(daysText(96, NAMES)).toBe('Sa, So');
      expect(daysText(127, NAMES)).toBe('Mo–So');
      expect(daysText(1 | 4 | 8 | 16, NAMES)).toBe('Mo, Mi–Fr');
      expect(daysText(0, NAMES)).toBe('');
    });

    it('lists the windows the machine holds, with their number', () => {
      const scheduler: SanremoScheduler = {
        enabled: true,
        slots: [null, WINDOW, null, null, { ...WINDOW, days: 96 }, null],
      };
      expect(scheduleWindows(scheduler)).toEqual([
        { slot: 2, value: WINDOW },
        { slot: 5, value: { ...WINDOW, days: 96 } },
      ]);
      expect(freeWindow(scheduler)).toBe(1);
      expect(freeWindow({ enabled: true, slots: Array(6).fill(WINDOW) })).toBe(
        undefined,
      );
    });

    it('takes a window without days for an empty one', () => {
      const scheduler: SanremoScheduler = {
        enabled: false,
        slots: [{ ...WINDOW, days: 0 }, WINDOW, null, null, null, null],
      };
      expect(scheduleWindows(scheduler).map((window) => window.slot)).toEqual([
        2,
      ]);
      expect(freeWindow(scheduler)).toBe(1);
    });

    it('takes two windows for the same when they switch alike, and two free slots too', () => {
      expect(sameWindow(WINDOW, { ...WINDOW })).toBeTrue();
      expect(sameWindow(WINDOW, { ...WINDOW, offMinute: 31 })).toBeFalse();
      expect(sameWindow(WINDOW, { ...WINDOW, after: 'off' })).toBeFalse();
      expect(sameWindow(null, { ...WINDOW, days: 0 })).toBeTrue();
      expect(sameWindow(null, null)).toBeTrue();
      expect(sameWindow(null, WINDOW)).toBeFalse();
      expect(sameWindow(WINDOW, null)).toBeFalse();
    });

    it('says whether the machine holds the window it was sent', () => {
      expect(windowOutcome(WINDOW, { ...WINDOW })).toBe('accepted');
      // The documentation names ecoMode one way to read and the other to write.
      expect(windowOutcome(WINDOW, { ...WINDOW, after: 'off' })).toBe(
        'afterSwapped',
      );
      expect(windowOutcome(WINDOW, { ...WINDOW, onHour: 7 })).toBe('differs');
      expect(
        windowOutcome(WINDOW, { ...WINDOW, onHour: 7, after: 'off' }),
      ).toBe('differs');
      expect(windowOutcome(WINDOW, null)).toBe('differs');
    });
  });
});
