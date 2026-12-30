import { FlowSeriesBuffer } from '../flow-series-buffer';
import {
  cursorClock,
  cursorStep,
  lineEndNames,
  namesBeside,
  readoutAt,
  stackBoxes,
  steppedCursor,
  valueTable,
  wholeRowsHeight,
} from '../graph-readout';
import type { SeriesDef } from '../series-def';

function def(
  id: SeriesDef['id'],
  unit: string,
  kind: SeriesDef['kind'] = 'live',
): SeriesDef {
  return {
    id,
    kind,
    label: `name of ${id}`,
    unit,
    axisId: 'weight',
    colour: { light: '#111111', dark: '#eeeeee' },
  };
}

describe('graph readout', () => {
  describe('cursorStep', () => {
    it('moves a short brew by a second and a long one by five', () => {
      expect(cursorStep(30)).toBe(1);
      expect(cursorStep(90)).toBe(1);
      expect(cursorStep(90.1)).toBe(5);
      expect(cursorStep(275)).toBe(5);
    });
  });

  describe('steppedCursor', () => {
    it('steps within the brew, in tenths', () => {
      expect(steppedCursor(19.3, 1, 1, 30)).toBe(20.3);
      expect(steppedCursor(0.4, -1, 1, 30)).toBe(0);
      expect(steppedCursor(28, 1, 5, 30)).toBe(30);
      expect(steppedCursor(0.1 + 0.2, 1, 1, 30)).toBe(1.3);
    });
  });

  describe('cursorClock', () => {
    it('writes tenths on a short graph in the app language', () => {
      expect(cursorClock(19.34, 30, 'de')).toBe('0:19,3');
      expect(cursorClock(5.2, 30, 'en')).toBe('0:05.2');
      expect(cursorClock(59.96, 59, 'en')).toBe('1:00.0');
      expect(cursorClock(-2, 30, 'en')).toBe('0:00.0');
    });

    it('writes whole seconds from a graph of a minute on', () => {
      expect(cursorClock(275.4, 275, 'de')).toBe('4:35');
      expect(cursorClock(9, 60, 'en')).toBe('0:09');
    });
  });

  describe('valueTable', () => {
    it('has a row a second with the value of each shown live series', () => {
      const live = new FlowSeriesBuffer();
      for (let s = 0; s <= 2; s++) {
        live.append('weight', s, s * 2);
      }
      live.append('pressure', 2, 9);
      const shown = [
        def('weight', 'g'),
        def('pressure', 'bar'),
        def('weight', 'g', 'reference'),
      ];

      expect(valueTable(live, shown, 'de')).toEqual({
        step: 1,
        heads: ['name of weight', 'name of pressure'],
        rows: [
          { time: '0:00', values: ['0,0 g', '9,0 bar'] },
          { time: '0:01', values: ['2,0 g', '9,0 bar'] },
          { time: '0:02', values: ['4,0 g', '9,0 bar'] },
        ],
      });
    });

    it('has a row every ten seconds on a long brew', () => {
      const live = new FlowSeriesBuffer();
      live.append('weight', 0, 0);
      live.append('weight', 275, 250);

      const table = valueTable(live, [def('weight', 'g')], 'en');
      expect(table.step).toBe(10);
      expect(table.rows.length).toBe(28);
      expect(table.rows.at(-1)?.time).toBe('4:30');
    });
  });

  describe('readoutAt', () => {
    it('gives each live series its value at the cursor and that of its reference', () => {
      const live = new FlowSeriesBuffer();
      const ref = new FlowSeriesBuffer();
      for (let s = 0; s <= 10; s++) {
        live.append('weight', s, s * 2);
        live.append('pressure', s, 9);
        ref.append('weight', s, s);
      }
      const shown = [def('weight', 'g'), def('pressure', 'bar')];

      expect(readoutAt(4.2, live, ref, shown, false, 'de')).toEqual([
        {
          id: 'weight',
          label: 'name of weight',
          colour: '#111111',
          value: '8,0 g',
          reference: '4,0 g',
        },
        {
          id: 'pressure',
          label: 'name of pressure',
          colour: '#111111',
          value: '9,0 bar',
          reference: undefined,
        },
      ]);
    });

    it('leaves out references, series without a sample and the reference while hidden', () => {
      const live = new FlowSeriesBuffer();
      live.append('weight', 0, 1);
      const shown = [def('weight', ''), def('weight', 'g', 'reference')];

      expect(readoutAt(0, live, null, shown, true, 'en')).toEqual([
        {
          id: 'weight',
          label: 'name of weight',
          colour: '#eeeeee',
          value: '1.0',
          reference: undefined,
        },
      ]);
      expect(readoutAt(0, live, null, [def('pressure', 'bar')], false, 'en'))
        .withContext('no data')
        .toEqual([]);
    });
  });

  describe('stackBoxes', () => {
    it('centres far-apart boxes on their targets', () => {
      expect(stackBoxes([200, 50], [20, 20], 400)).toEqual([190, 40]);
    });

    it('pushes overlapping boxes down, in input order', () => {
      expect(stackBoxes([110, 100, 105], [20, 20, 20], 400)).toEqual([
        130, 90, 110,
      ]);
    });

    it('gives a wrapped box the room of its lines', () => {
      expect(stackBoxes([100, 102], [40, 20], 400)).toEqual([80, 120]);
    });

    it('packs boxes upwards from the bottom edge', () => {
      expect(stackBoxes([390, 395], [20, 20], 380)).toEqual([340, 360]);
    });

    it('never lets boxes overlap, even where the plot is too small', () => {
      expect(stackBoxes([10, 10, 10], [20, 20, 20], 30)).toEqual([0, 20, 40]);
      const heights = [36, 72, 36, 108, 36];
      const tops = stackBoxes([5, 300, 8, 6, 290], heights, 200);
      const boxes = tops
        .map((top, i) => ({ top, bottom: top + heights[i] }))
        .sort((a, b) => a.top - b.top);
      expect(boxes[0].top).toBeGreaterThanOrEqual(0);
      boxes.slice(1).forEach((box, k) => {
        expect(box.top).toBeGreaterThanOrEqual(boxes[k].bottom);
      });
    });

    it('handles no boxes', () => {
      expect(stackBoxes([], [], 100)).toEqual([]);
    });
  });

  describe('lineEndNames', () => {
    const names = [
      { id: 'weight', label: 'Weight' },
      { id: 'pressure', label: 'Pressure' },
      { id: 'temperature', label: 'Temperature' },
    ];
    const ends = new Map([
      ['weight', 30],
      ['pressure', 32],
    ]);

    it('sets each name at the end of its line, apart and inside the plot', () => {
      expect(lineEndNames(names, ends, 200, 20)).toEqual([
        { id: 'weight', label: 'Weight', top: 20 },
        { id: 'pressure', label: 'Pressure', top: 40 },
      ]);
    });

    it('keeps room for a name that wraps onto more lines', () => {
      expect(
        lineEndNames(names, ends, 200, 20, new Map([['weight', 40]])),
      ).toEqual([
        { id: 'weight', label: 'Weight', top: 10 },
        { id: 'pressure', label: 'Pressure', top: 50 },
      ]);
    });
  });

  describe('namesBeside', () => {
    it('sets the names beside the plot while they fit there', () => {
      expect(namesBeside(1, [20, 40], 60)).toBeTrue();
    });

    it('moves them below the plot where they are higher than it', () => {
      expect(namesBeside(1, [20, 41], 60)).toBeFalse();
    });

    it('moves them below the plot with large text, from the measured 130 %', () => {
      expect(namesBeside(1.2998, [20], 400)).toBeFalse();
      expect(namesBeside(1.25, [20], 400)).toBeTrue();
    });
  });

  describe('wholeRowsHeight', () => {
    // Rows 20 high, 2 apart; the third with its reference below is 40.
    const ends = [20, 42, 84, 106];

    it('ends the list at the last row that fits whole', () => {
      expect(wholeRowsHeight(ends, 90)).toBe(84);
      expect(wholeRowsHeight(ends, 70)).toBe(42);
    });

    it('lets a row end a pixel outside the room, as layout rounds', () => {
      expect(wholeRowsHeight(ends, 83.4)).toBe(84);
    });

    it('keeps the first row even where it does not fit', () => {
      expect(wholeRowsHeight(ends, 12)).toBe(20);
    });

    it('leaves the list as it is when every row fits', () => {
      expect(wholeRowsHeight(ends, 106)).toBeUndefined();
      expect(wholeRowsHeight([], 0)).toBeUndefined();
    });

    it('keeps both entries of a line of two columns whole', () => {
      expect(wholeRowsHeight([20, 40, 62, 82], 60)).toBe(40);
    });
  });
});
