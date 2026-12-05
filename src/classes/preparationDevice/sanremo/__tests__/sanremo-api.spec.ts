import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import {
  parseSanremoCounters,
  parseSanremoIdInfo,
  parseSanremoName,
  parseSanremoResult,
  parseSanremoScheduler,
  parseSanremoSteamPressure,
  parseSanremoTemperature,
  SANREMO_ALARM_BITS,
  SANREMO_API_ERROR_CODES,
  SANREMO_SCHEDULER_END_MODE,
  SANREMO_STEAM_PRESSURE_RANGE,
  SANREMO_WARNING_BITS,
  sanremoActionPath,
  sanremoAlarmKeys,
  SanremoApiError,
  sanremoDays,
  sanremoDaysMask,
  sanremoErrorKey,
  sanremoMachineState,
  sanremoSchedulerSwitchPath,
  sanremoSetSchedulerSlotPath,
  sanremoSetSteamPressurePath,
  sanremoSetTemperaturePath,
  sanremoTemperaturePath,
  sanremoWarningKeys,
} from '../sanremo-api';

function translated(json: object, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown>)?.[part],
      json,
    );
}

function errorCode(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return error instanceof SanremoApiError ? error.code : 'OTHER';
  }
  return 'NONE';
}

const SLOT = {
  onHour: 10,
  onMinute: 45,
  offHour: 11,
  offMinute: 50,
  days: 3,
  after: 'eco' as const,
};

describe('Sanremo official Local API', () => {
  describe('/api/id', () => {
    const ANSWER = {
      id: 'Sanremo YOU',
      mac: '5CCF7F8DAA59',
      apSsid: 'SANREMO-YOU-7F8DAA59',
      apWpaPwd: '00000000',
      staSsid: 'WiNET',
      fwVerWifi: '0.08.000',
      serialNumber: 'SN-123',
      fwType: '00FE',
      fwBoard: '1.41',
      fwDisplay: '1.39',
    };

    it('takes only the firmware versions', () => {
      const info = parseSanremoIdInfo(ANSWER);

      expect(info).toEqual({
        fwVerWifi: '0.08.000',
        fwType: '00FE',
        fwBoard: '1.41',
        fwDisplay: '1.39',
      });
      const kept = JSON.stringify(info);
      for (const secret of [
        '5CCF7F8DAA59',
        'SANREMO-YOU',
        '00000000',
        'WiNET',
        'SN-123',
      ]) {
        expect(kept).not.toContain(secret);
      }
    });

    it('leaves a missing or odd version empty and refuses no object', () => {
      expect(parseSanremoIdInfo({ fwBoard: 141 })).toEqual({
        fwVerWifi: '',
        fwType: '',
        fwBoard: '',
        fwDisplay: '',
      });
      expect(errorCode(() => parseSanremoIdInfo('Sanremo'))).toBe('BAD_ANSWER');
      expect(errorCode(() => parseSanremoIdInfo(null))).toBe('BAD_ANSWER');
    });
  });

  describe('temperatures', () => {
    it('reads group and coffee boiler with their field names', () => {
      expect(sanremoTemperaturePath('group')).toBe('/api/temperature/group');
      expect(sanremoTemperaturePath('coffeBoiler')).toBe(
        '/api/temperature/coffeBoiler',
      );
      expect(parseSanremoTemperature({ tempGroup: 95.2 }, 'group')).toBe(95.2);
      expect(
        parseSanremoTemperature({ coffeeBoiler: 94.2 }, 'coffeBoiler'),
      ).toBe(94.2);
      expect(
        errorCode(() =>
          parseSanremoTemperature({ tempGroup: 95.2 }, 'coffeBoiler'),
        ),
      ).toBe('BAD_ANSWER');
    });

    it('sets in tenths from 80.0 to 110.0 °C', () => {
      expect(sanremoSetTemperaturePath('group', 94.2)).toBe(
        '/api/temperature/group/942',
      );
      expect(sanremoSetTemperaturePath('coffeBoiler', 80)).toBe(
        '/api/temperature/coffeBoiler/800',
      );
      expect(sanremoSetTemperaturePath('coffeBoiler', 110)).toBe(
        '/api/temperature/coffeBoiler/1100',
      );
      // Floating point: 93.3 × 10 is 932.9999…
      expect(sanremoSetTemperaturePath('group', 93.3)).toBe(
        '/api/temperature/group/933',
      );
    });

    it('refuses a temperature outside the range instead of cutting it', () => {
      expect(errorCode(() => sanremoSetTemperaturePath('group', 79.9))).toBe(
        'OUT_OF_RANGE',
      );
      expect(errorCode(() => sanremoSetTemperaturePath('group', 110.1))).toBe(
        'OUT_OF_RANGE',
      );
      expect(errorCode(() => sanremoSetTemperaturePath('group', NaN))).toBe(
        'OUT_OF_RANGE',
      );
    });
  });

  describe('steam pressure', () => {
    it('reads bar and sets bar × 10 within the provisional range', () => {
      expect(SANREMO_STEAM_PRESSURE_RANGE).toEqual({ min: 0.5, max: 2.5 });
      expect(parseSanremoSteamPressure({ steamPressure: 1.5 })).toBe(1.5);
      expect(sanremoSetSteamPressurePath(1.5)).toBe(
        '/api/pressure/steamPressure/15',
      );
      expect(sanremoSetSteamPressurePath(0.5)).toBe(
        '/api/pressure/steamPressure/5',
      );
      expect(sanremoSetSteamPressurePath(2.5)).toBe(
        '/api/pressure/steamPressure/25',
      );
      expect(errorCode(() => sanremoSetSteamPressurePath(0))).toBe(
        'OUT_OF_RANGE',
      );
      expect(errorCode(() => sanremoSetSteamPressurePath(2.6))).toBe(
        'OUT_OF_RANGE',
      );
      expect(errorCode(() => parseSanremoSteamPressure({}))).toBe('BAD_ANSWER');
    });
  });

  describe('scheduler', () => {
    const ANSWER = {
      enabled: 1,
      slot1: {
        onHH: 7,
        onMM: 24,
        offHH: 9,
        offMM: 25,
        maskDays: 3,
        ecoMode: 0,
      },
      slot2: {
        onHH: 0,
        onMM: 1,
        offHH: 68,
        offMM: 7,
        maskDays: 37,
        ecoMode: 0,
      },
      slot4: {
        onHH: 10,
        onMM: 45,
        offHH: 11,
        offMM: 50,
        maskDays: 3,
        ecoMode: 1,
      },
      slot6: {
        onHH: 0,
        onMM: 0,
        offHH: 255,
        offMM: 254,
        maskDays: 127,
        ecoMode: 1,
      },
    };

    it('reads six windows and leaves unused or broken ones empty', () => {
      const scheduler = parseSanremoScheduler(ANSWER);

      expect(scheduler.enabled).toBeTrue();
      expect(scheduler.slots.length).toBe(6);
      expect(scheduler.slots[0]).toEqual({
        onHour: 7,
        onMinute: 24,
        offHour: 9,
        offMinute: 25,
        days: 3,
        after: 'off',
      });
      expect(scheduler.slots[1]).toBeNull();
      expect(scheduler.slots[2]).toBeNull();
      expect(scheduler.slots[3]).toEqual(SLOT);
      expect(scheduler.slots[5]).toBeNull();
      expect(parseSanremoScheduler({ enabled: 0 }).enabled).toBeFalse();
      expect(errorCode(() => parseSanremoScheduler([]))).toBe('BAD_ANSWER');
    });

    it('writes a window with the same numbers it reads', () => {
      expect(SANREMO_SCHEDULER_END_MODE).toEqual({ off: 0, eco: 1 });
      // The example of the documentation writes what it reads in slot 4.
      expect(sanremoSetSchedulerSlotPath(1, SLOT)).toBe(
        '/api/scheduler/slot1/10/45/11/50/3/1',
      );
      expect(sanremoSetSchedulerSlotPath(6, { ...SLOT, after: 'off' })).toBe(
        '/api/scheduler/slot6/10/45/11/50/3/0',
      );
    });

    it('refuses windows the machine cannot hold', () => {
      expect(errorCode(() => sanremoSetSchedulerSlotPath(0, SLOT))).toBe(
        'OUT_OF_RANGE',
      );
      expect(errorCode(() => sanremoSetSchedulerSlotPath(7, SLOT))).toBe(
        'OUT_OF_RANGE',
      );
      expect(
        errorCode(() =>
          sanremoSetSchedulerSlotPath(1, { ...SLOT, onHour: 24 }),
        ),
      ).toBe('OUT_OF_RANGE');
      expect(
        errorCode(() =>
          sanremoSetSchedulerSlotPath(1, { ...SLOT, offMinute: 60 }),
        ),
      ).toBe('OUT_OF_RANGE');
      expect(
        errorCode(() => sanremoSetSchedulerSlotPath(1, { ...SLOT, days: 128 })),
      ).toBe('OUT_OF_RANGE');
      expect(
        errorCode(() => sanremoSetSchedulerSlotPath(1, { ...SLOT, days: 0.5 })),
      ).toBe('OUT_OF_RANGE');
    });

    it('switches the scheduler on and off', () => {
      expect(sanremoSchedulerSwitchPath(true)).toBe('/api/scheduler/on');
      expect(sanremoSchedulerSwitchPath(false)).toBe('/api/scheduler/off');
    });

    it('turns days into the bit mask Monday = 1 … Sunday = 64 and back', () => {
      expect(sanremoDaysMask([0, 1])).toBe(3);
      expect(sanremoDaysMask([6, 0, 6])).toBe(65);
      expect(sanremoDays(37)).toEqual([0, 2, 5]);
      expect(sanremoDays(127)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    });
  });

  describe('name, counters, buttons', () => {
    it('reads the name', () => {
      expect(parseSanremoName({ name: 'SANREMO YOU' })).toBe('SANREMO YOU');
      expect(errorCode(() => parseSanremoName({ name: 5 }))).toBe('BAD_ANSWER');
    });

    it('reads the counters and leaves a missing one empty', () => {
      expect(
        parseSanremoCounters({
          key1: 38,
          key2: 37,
          key3: 1,
          keyM: 4,
          lever: 11,
          steam: 0,
          tea: 1,
          totals: 92,
        }),
      ).toEqual({
        key1: 38,
        key2: 37,
        key3: 1,
        keyM: 4,
        lever: 11,
        steam: 0,
        tea: 1,
        totals: 92,
      });
      expect(parseSanremoCounters({ totals: 5 }).key1).toBeNull();
      expect(errorCode(() => parseSanremoCounters(7))).toBe('BAD_ANSWER');
    });

    it('starts and stops each button and the paddle', () => {
      expect(sanremoActionPath('pad', 'start')).toBe('/api/action/pad/start');
      expect(sanremoActionPath('man', 'stop')).toBe('/api/action/man/stop');
      expect(sanremoActionPath('p3', 'start')).toBe('/api/action/p3/start');
    });
  });

  describe('answers and state', () => {
    it('accepts only result true', () => {
      expect(() => parseSanremoResult({ result: true })).not.toThrow();
      expect(errorCode(() => parseSanremoResult({ result: false }))).toBe(
        'REJECTED',
      );
      expect(errorCode(() => parseSanremoResult({}))).toBe('BAD_ANSWER');
      expect(errorCode(() => parseSanremoResult('ok'))).toBe('BAD_ANSWER');
    });

    it('tells off, on and standby (ECO) apart', () => {
      expect(sanremoMachineState(0)).toBe('off');
      expect(sanremoMachineState(1)).toBe('on');
      expect(sanremoMachineState(2)).toBe('eco');
      expect(sanremoMachineState(9)).toBe('unknown');
      expect(sanremoMachineState(undefined)).toBe('unknown');
    });
  });

  describe('alarms and warnings', () => {
    it('names every documented alarm bit', () => {
      expect(SANREMO_ALARM_BITS.length).toBe(16);
      expect(sanremoAlarmKeys(0)).toEqual([]);
      expect(sanremoAlarmKeys(0x08 | 0x2000)).toEqual([
        'PREPARATION_DEVICE.SANREMO_YOU_ALARM.NO_TANK',
        'PREPARATION_DEVICE.SANREMO_YOU_ALARM.PUMP_PRESSURE_SENSOR_OPEN',
      ]);
    });

    it('names the documented warnings and does not hide the others', () => {
      expect(sanremoWarningKeys(0x80)).toEqual([
        'PREPARATION_DEVICE.SANREMO_YOU_WARNING.MACHINE_BLOCKED',
      ]);
      expect(sanremoWarningKeys(0x02 | 0x04 | 0x100)).toEqual([
        'PREPARATION_DEVICE.SANREMO_YOU_WARNING.LOW_BOILER_LEVEL',
        'PREPARATION_DEVICE.SANREMO_YOU_WARNING.UNKNOWN',
      ]);
      expect(sanremoAlarmKeys(0x10000)).toEqual([
        'PREPARATION_DEVICE.SANREMO_YOU_ALARM.UNKNOWN',
      ]);
    });

    it('reads no number as no message', () => {
      expect(sanremoAlarmKeys(undefined)).toEqual([]);
      expect(sanremoWarningKeys('3')).toEqual([]);
    });
  });

  describe('errors', () => {
    it('names a text for each error and for anything else', () => {
      expect(sanremoErrorKey(new SanremoApiError('REJECTED'))).toBe(
        'PREPARATION_DEVICE.SANREMO_YOU_ERROR.REJECTED',
      );
      expect(sanremoErrorKey(new Error('boom'))).toBe(
        'PREPARATION_DEVICE.SANREMO_YOU_ERROR.UNKNOWN',
      );
      expect(new SanremoApiError('HTTP_STATUS', '503').message).toBe(
        'HTTP_STATUS: 503',
      );
    });

    it('has an English and a German text for every key it names', () => {
      const keys = [
        ...SANREMO_API_ERROR_CODES.map((code) =>
          sanremoErrorKey(new SanremoApiError(code)),
        ),
        sanremoErrorKey(undefined),
        ...SANREMO_ALARM_BITS.map(([bit]) => sanremoAlarmKeys(bit)[0]),
        ...SANREMO_WARNING_BITS.map(([bit]) => sanremoWarningKeys(bit)[0]),
        ...sanremoAlarmKeys(0x10000),
        ...sanremoWarningKeys(0x02),
      ];
      for (const key of keys) {
        expect(typeof translated(en, key))
          .withContext(key)
          .toBe('string');
        expect(typeof translated(de, key))
          .withContext(key)
          .toBe('string');
      }
    });
  });
});
