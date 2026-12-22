import { PreparationDeviceType } from '../../../classes/preparationDevice';
import {
  LiveDevices,
  liveDripSeconds,
  liveMeasureRow,
  liveReadingText,
  liveRecordingRow,
  liveSources,
  liveViewOnStart,
} from '../live-view-rules';

const NONE: LiveDevices = {
  scale: false,
  pressure: false,
  temperature: false,
  machine: null,
  espresso: true,
};

const ON = { maximize: true, barista: false, shown: false } as const;

describe('live view rules', () => {
  describe('liveViewOnStart', () => {
    it('opens for every device that delivers values', () => {
      expect(liveViewOnStart({ ...NONE, scale: true }, ON)).toBe(true);
      expect(liveViewOnStart({ ...NONE, temperature: true }, ON)).toBe(true);
      expect(liveViewOnStart({ ...NONE, pressure: true }, ON)).toBe(true);
      for (const machine of [
        PreparationDeviceType.SANREMO_YOU,
        PreparationDeviceType.METICULOUS,
        PreparationDeviceType.MOVE2,
      ]) {
        expect(liveViewOnStart({ ...NONE, machine }, ON)).toBe(true);
      }
    });

    it('stays in the form without a device', () => {
      expect(liveViewOnStart(NONE, ON)).toBe(false);
    });

    it('takes a pressure sensor alone only for espresso', () => {
      expect(
        liveViewOnStart({ ...NONE, pressure: true, espresso: false }, ON),
      ).toBe(false);
    });

    it('follows the setting, leaves out the barista mode and opens once', () => {
      const scale = { ...NONE, scale: true };
      expect(liveViewOnStart(scale, { ...ON, maximize: false })).toBe(false);
      expect(liveViewOnStart(scale, { ...ON, barista: true })).toBe(false);
      expect(liveViewOnStart(scale, { ...ON, shown: true })).toBe(false);
    });
  });

  describe('liveMeasureRow', () => {
    it('shows weight with flow, pressure and temperature beside', () => {
      expect(
        liveMeasureRow(
          {
            ...NONE,
            scale: true,
            pressure: true,
            machine: PreparationDeviceType.SANREMO_YOU,
          },
          false,
        ),
      ).toEqual({ main: 'weight', side: ['flow', 'pressure', 'temperature'] });
    });

    it('adds the coffee extraction time once the first drip is taken', () => {
      expect(
        liveMeasureRow(
          { ...NONE, scale: true, pressure: true, temperature: true },
          true,
        ),
      ).toEqual({
        main: 'weight',
        side: ['flow', 'pressure', 'temperature', 'dripTime'],
      });
    });

    it('takes the weight of a Meticulous from its own load cell', () => {
      expect(
        liveMeasureRow(
          { ...NONE, machine: PreparationDeviceType.METICULOUS },
          false,
        ),
      ).toEqual({ main: 'weight', side: ['flow', 'pressure'] });
    });

    it('puts the next value first without a scale', () => {
      expect(
        liveMeasureRow({ ...NONE, pressure: true, temperature: true }, false),
      ).toEqual({ main: 'pressure', side: ['temperature'] });
      expect(liveMeasureRow({ ...NONE, temperature: true }, false)).toEqual({
        main: 'temperature',
        side: [],
      });
      expect(liveMeasureRow(NONE, false)).toEqual({ main: null, side: [] });
    });

    it('leaves out the pressure outside espresso', () => {
      expect(
        liveMeasureRow(
          { ...NONE, scale: true, pressure: true, espresso: false },
          false,
        ),
      ).toEqual({ main: 'weight', side: ['flow'] });
    });

    it('leaves out the pressure of a machine at a filter preparation', () => {
      expect(
        liveMeasureRow(
          {
            ...NONE,
            scale: true,
            machine: PreparationDeviceType.SANREMO_YOU,
            espresso: false,
          },
          false,
        ),
      ).toEqual({ main: 'weight', side: ['flow', 'temperature'] });
    });
  });

  describe('liveSources', () => {
    const names = {
      scale: 'Bookoo Themis',
      pressure: 'Bookoo Pressure',
      temperature: 'Combustion',
      machine: 'Sanremo YOU',
    };

    it('names the device of each value, in the order of the row', () => {
      expect(
        liveSources(
          {
            ...NONE,
            scale: true,
            machine: PreparationDeviceType.SANREMO_YOU,
          },
          names,
        ),
      ).toEqual([
        { value: 'weight', names: ['Bookoo Themis'] },
        { value: 'pressure', names: ['Sanremo YOU'] },
        { value: 'temperature', names: ['Sanremo YOU'] },
      ]);
    });

    it('names both devices that deliver the same value', () => {
      expect(
        liveSources(
          {
            ...NONE,
            pressure: true,
            machine: PreparationDeviceType.SANREMO_YOU,
          },
          names,
        )[0],
      ).toEqual({
        value: 'pressure',
        names: ['Bookoo Pressure', 'Sanremo YOU'],
      });
    });

    it('names the Meticulous for its weight and the scale beside it', () => {
      expect(
        liveSources(
          { ...NONE, scale: true, machine: PreparationDeviceType.METICULOUS },
          { ...names, machine: 'Meticulous' },
        ),
      ).toEqual([
        { value: 'weight', names: ['Bookoo Themis', 'Meticulous'] },
        { value: 'pressure', names: ['Meticulous'] },
      ]);
    });

    it('leaves out a device without a name', () => {
      expect(liveSources({ ...NONE, scale: true }, {})).toEqual([]);
    });
  });

  describe('liveDripSeconds', () => {
    it('counts from the first drip on', () => {
      expect(liveDripSeconds(24, 7)).toBe(17);
    });

    it('is nothing before the first drip', () => {
      expect(liveDripSeconds(24, 0)).toBeUndefined();
      expect(liveDripSeconds(24, undefined)).toBeUndefined();
    });

    it('never runs backwards', () => {
      expect(liveDripSeconds(5, 7)).toBe(0);
    });
  });

  describe('liveRecordingRow', () => {
    const scale = { ...NONE, scale: true };

    it('stands in the form while the brew runs with a device and the live view is closed', () => {
      expect(liveRecordingRow(scale, 'running', false)).toBe(true);
    });

    it('goes while the live view is open, before the start and after "Done"', () => {
      expect(liveRecordingRow(scale, 'running', true)).toBe(false);
      expect(liveRecordingRow(scale, 'before', false)).toBe(false);
      expect(liveRecordingRow(scale, 'waiting', false)).toBe(false);
      expect(liveRecordingRow(scale, 'done', false)).toBe(false);
    });

    it('needs a device that delivers values', () => {
      expect(liveRecordingRow(NONE, 'running', false)).toBe(false);
    });
  });
  describe('liveReadingText', () => {
    it('writes weight, flow and pressure with one decimal in the language of the app', () => {
      expect(liveReadingText('weight', 36, 'de')).toBe('36,0');
      expect(liveReadingText('flow', 1.64, 'en')).toBe('1.6');
      expect(liveReadingText('pressure', 12.42, 'en')).toBe('12.4');
    });

    it('writes the temperature with at most one decimal', () => {
      expect(liveReadingText('temperature', 71.49, 'en')).toBe('71.5');
      expect(liveReadingText('temperature', 93, 'de')).toBe('93');
    });

    it('takes a reading sent as text and leaves a missing one as a dash', () => {
      expect(liveReadingText('weight', '18.25', 'en')).toBe('18.3');
      expect(liveReadingText('weight', undefined, 'en')).toBe('–');
      expect(liveReadingText('pressure', 'abc', 'en')).toBe('–');
    });
  });
});
