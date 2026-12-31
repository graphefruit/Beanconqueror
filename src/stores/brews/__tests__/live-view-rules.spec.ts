import type { Suppliers } from '../../../brew-session/rules/measure-sources';
import { NO_SUPPLIERS } from '../../../test-utils/no-suppliers';
import {
  graphIsEmpty,
  liveDripSeconds,
  liveMeasureRow,
  liveReadingText,
  liveRecordingRow,
  liveSources,
  liveViewOnStart,
} from '../live-view-rules';

const by = (suppliers: Partial<Suppliers>): Suppliers => ({
  ...NO_SUPPLIERS,
  ...suppliers,
});

const ON = { maximize: true, barista: false, shown: false } as const;

describe('live view rules', () => {
  describe('liveViewOnStart', () => {
    it('opens for every value that a device delivers', () => {
      for (const from of [
        { weight: 'scale' },
        { pressure: 'pressureSensor' },
        { temperature: 'machine' },
      ] as const) {
        expect(liveViewOnStart(by(from), ON))
          .withContext(JSON.stringify(from))
          .toBe(true);
      }
    });

    it('stays in the form without a device', () => {
      expect(liveViewOnStart(NO_SUPPLIERS, ON)).toBe(false);
    });

    it('follows the setting, leaves out the barista mode and opens once', () => {
      const scale = by({ weight: 'scale' });
      expect(liveViewOnStart(scale, { ...ON, maximize: false })).toBe(false);
      expect(liveViewOnStart(scale, { ...ON, barista: true })).toBe(false);
      expect(liveViewOnStart(scale, { ...ON, shown: true })).toBe(false);
    });
  });

  describe('graphIsEmpty', () => {
    const NOTHING = { stored: false, recorded: false };

    it('is so while no device measures and nothing was recorded or stored', () => {
      expect(graphIsEmpty(NO_SUPPLIERS, NOTHING)).toBeTrue();
    });

    it('is not so from the start with a connected scale, so that no button of the header is swapped later', () => {
      expect(graphIsEmpty(by({ weight: 'scale' }), NOTHING)).toBeFalse();
    });

    it('is not so for the graph of an edited brew, nor once values were recorded', () => {
      expect(
        graphIsEmpty(NO_SUPPLIERS, { ...NOTHING, stored: true }),
      ).toBeFalse();
      expect(
        graphIsEmpty(NO_SUPPLIERS, { ...NOTHING, recorded: true }),
      ).toBeFalse();
    });
  });

  describe('liveMeasureRow', () => {
    it('shows weight with flow, pressure and temperature beside, whoever delivers them', () => {
      const row = { main: 'weight', side: ['flow', 'pressure', 'temperature'] };
      for (const from of [
        { weight: 'scale', pressure: 'machine', temperature: 'machine' },
        {
          weight: 'machine',
          pressure: 'pressureSensor',
          temperature: 'thermometer',
        },
      ] as const) {
        expect(liveMeasureRow(by(from), false)).toEqual(
          row as ReturnType<typeof liveMeasureRow>,
        );
      }
    });

    it('adds the coffee extraction time once the first drip is taken', () => {
      expect(
        liveMeasureRow(
          by({
            weight: 'scale',
            pressure: 'pressureSensor',
            temperature: 'thermometer',
          }),
          true,
        ),
      ).toEqual({
        main: 'weight',
        side: ['flow', 'pressure', 'temperature', 'dripTime'],
      });
      expect(liveMeasureRow(by({ pressure: 'machine' }), true))
        .withContext('nobody weighs it')
        .toEqual({ main: 'pressure', side: [] });
    });

    it('puts the next value first without a weight', () => {
      expect(
        liveMeasureRow(
          by({ pressure: 'pressureSensor', temperature: 'thermometer' }),
          false,
        ),
      ).toEqual({ main: 'pressure', side: ['temperature'] });
      expect(liveMeasureRow(by({ temperature: 'thermometer' }), false)).toEqual(
        { main: 'temperature', side: [] },
      );
      expect(liveMeasureRow(NO_SUPPLIERS, false)).toEqual({
        main: null,
        side: [],
      });
    });
  });

  describe('liveSources', () => {
    it('names the device of each value, in the order of the row', () => {
      const from = by({
        weight: 'scale',
        pressure: 'machine',
        temperature: 'thermometer',
        water: 'machine',
      });
      const names = {
        scale: 'Bookoo Themis',
        pressureSensor: 'Bookoo Pressure',
        thermometer: 'Combustion',
        machine: 'Move 2',
      };
      expect(liveSources(from, names)).toEqual([
        { value: 'weight', name: 'Bookoo Themis' },
        { value: 'pressure', name: 'Move 2' },
        { value: 'temperature', name: 'Combustion' },
      ]);
      expect(liveSources(from, { machine: 'Move 2' }))
        .withContext('leaves out one without a name')
        .toEqual([{ value: 'pressure', name: 'Move 2' }]);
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
    const scale = by({ weight: 'scale' });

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
      expect(liveRecordingRow(NO_SUPPLIERS, 'running', false)).toBe(false);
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
