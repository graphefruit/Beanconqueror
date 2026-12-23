import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { sanremoActionPath } from '../sanremo-api';
import {
  SANREMO_LAG,
  sanremoProgramLag,
  sanremoProgramNamed,
  sanremoProgramOfMode,
} from '../sanremo-programs';

describe('sanremo-programs', () => {
  describe('the buttons a brew mode starts and stops', () => {
    // The paths the device sent before the table, byte for byte.
    const before: [SanremoYOUMode, string][] = [
      [SanremoYOUMode.MANUAL_CONTROLLING, '/api/action/man/'],
      [SanremoYOUMode.PROFILE_P1_CONTROLLING, '/api/action/p1/'],
      [SanremoYOUMode.PROFILE_P2_CONTROLLING, '/api/action/p2/'],
      [SanremoYOUMode.PROFILE_P3_CONTROLLING, '/api/action/p3/'],
    ];

    for (const [mode, path] of before) {
      it(`keeps the start and stop paths of ${mode}`, () => {
        const button = sanremoProgramOfMode(mode).button;
        expect(sanremoActionPath(button, 'start')).toBe(path + 'start');
        expect(sanremoActionPath(button, 'stop')).toBe(path + 'stop');
      });
    }

    it('has no program for listening or another mode', () => {
      expect(sanremoProgramOfMode(SanremoYOUMode.LISTENING)).toBeUndefined();
      expect(sanremoProgramOfMode(undefined)).toBeUndefined();
    });

    it('names the program and the number the machine reports for it', () => {
      expect(
        [
          SanremoYOUMode.PROFILE_P1_CONTROLLING,
          SanremoYOUMode.PROFILE_P2_CONTROLLING,
          SanremoYOUMode.PROFILE_P3_CONTROLLING,
          SanremoYOUMode.MANUAL_CONTROLLING,
        ].map((mode) => {
          const program = sanremoProgramOfMode(mode);
          return [program.program, program.number, program.lagParam];
        }),
      ).toEqual([
        ['P1', 1, 'residualLagTimeP1'],
        ['P2', 2, 'residualLagTimeP2'],
        ['P3', 3, 'residualLagTimeP3'],
        ['M', 4, 'residualLagTimeM'],
      ]);
    });
  });

  it('finds the number the machine reports by the name of a program, and none for a place', () => {
    const numbers = (['P1', 'P2', 'P3', 'M', 'single', undefined] as const).map(
      (program) => sanremoProgramNamed(program)?.number,
    );
    expect(numbers).toEqual([1, 2, 3, 4, undefined, undefined]);
  });

  describe('sanremoProgramLag', () => {
    const params = {
      residualLagTimeP1: 0.5,
      residualLagTimeP2: 0,
      residualLagTimeM: 0.8,
    };

    it('takes the stored lag of the program, also 0', () => {
      expect(sanremoProgramLag(params, 1)).toBe(0.5);
      expect(sanremoProgramLag(params, 2)).toBe(0);
      expect(sanremoProgramLag(params, 4)).toBe(0.8);
    });

    it('falls back to 0.9 s without a value, without parameters or for another number', () => {
      expect(SANREMO_LAG).toBe(0.9);
      expect(sanremoProgramLag(params, 3)).toBe(0.9);
      expect(sanremoProgramLag({ residualLagTimeP3: null }, 3)).toBe(0.9);
      expect(sanremoProgramLag(undefined, 1)).toBe(0.9);
      expect(sanremoProgramLag(params, 0)).toBe(0.9);
      expect(sanremoProgramLag(params, 5)).toBe(0.9);
    });
  });
});
