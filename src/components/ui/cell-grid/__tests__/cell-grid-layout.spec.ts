import { cellColumns, cellPlaces, largeText } from '../cell-grid-layout';

describe('cell grid layout', () => {
  describe('cellColumns', () => {
    // [cells, width, text size, columns]
    const cases: [number, number, number, number, string][] = [
      [4, 358, 16, 2, 'a phone at 390 pt: two'],
      [4, 264, 16, 2, 'a phone at 320 pt: two'],
      [
        4,
        264,
        20.8,
        2,
        'a narrow grid at 130 % on a wider screen: two, cells measured',
      ],
      [4, 358, 20.8, 2, 'a phone at 390 pt at 130 %: two'],
      [4, 398, 16, 2, 'a wide phone: never more than two'],
      [4, 690, 32, 1, 'a tablet at 200 %: one'],
      [4, 690, 16, 4, 'a tablet: four'],
      [3, 690, 16, 3, 'a tablet, three cells: three'],
      [6, 690, 16, 3, 'a tablet, six cells: three, no gap'],
      [5, 690, 16, 3, 'a tablet, five cells: the fewest gaps'],
      [8, 690, 16, 4, 'a tablet, eight cells: four'],
      [2, 690, 16, 2, 'a tablet, two cells: two'],
      [4, 600, 24, 2, 'a tablet at 150 %: two rows of two, no gap'],
      [1, 358, 16, 1, 'one cell'],
      [0, 358, 16, 1, 'no cell'],
      [4, 0, 16, 2, 'not measured yet: as a phone'],
    ];
    for (const [count, width, fontSize, columns, name] of cases) {
      it(name, () => {
        expect(cellColumns(count, width, fontSize)).toBe(columns);
      });
    }

    it('keeps pairs on a tablet where at most two are asked for', () => {
      expect(cellColumns(6, 690, 16, Number.POSITIVE_INFINITY, 2)).toBe(2);
      expect(cellColumns(1, 690, 16, Number.POSITIVE_INFINITY, 2)).toBe(1);
    });
  });

  describe('largeText', () => {
    // [screen width, text size, stacks]
    const cases: [number, number, boolean][] = [
      [320, 16, false],
      [320, 20.8, true],
      [390, 20.8, false],
      [390, 32, true],
      // 200 % measures a hair below 32 px.
      [390, 31.99, true],
      [1180, 32, true],
      [1180, 24, false],
    ];
    for (const [screen, fontSize, stacks] of cases) {
      it(`is ${stacks} at ${screen} pt and ${fontSize} px`, () => {
        expect(largeText(screen, fontSize)).toBe(stacks);
      });
    }

    // [text size, columns] in a grid of 264 on a 320 pt phone.
    const phone: [number, number][] = [
      [16, 2],
      [18.4, 2],
      [20.32, 1],
      [32, 1],
    ];
    for (const [fontSize, columns] of phone) {
      it(`gives a 320 pt phone at ${(fontSize / 16) * 100} % ${columns} columns`, () => {
        expect(cellColumns(4, 264, fontSize, 320)).toBe(columns);
      });
    }
  });

  describe('cellPlaces', () => {
    it('fills rows of two, the short last row evenly', () => {
      expect(cellPlaces([false, false, false], 2)).toEqual([
        { span: 6, top: true, start: true, end: false },
        { span: 6, top: true, start: false, end: true },
        { span: 12, top: false, start: true, end: true },
      ]);
    });

    it('gives a wide cell a row of its own, ending the row before it', () => {
      expect(
        cellPlaces([false, true, false, false], 2).map((place) => place.span),
      ).toEqual([12, 12, 6, 6]);
      expect(
        cellPlaces([true, false, false], 2).map((place) => place.top),
      ).toEqual([true, false, false]);
    });

    it('shares a short row of four columns evenly', () => {
      expect(
        cellPlaces([false, false, false, false, false, false, false], 4).map(
          (place) => place.span,
        ),
      ).toEqual([3, 3, 3, 3, 4, 4, 4]);
    });

    it('stacks every cell in one column', () => {
      expect(cellPlaces([false, false], 1)).toEqual([
        { span: 12, top: true, start: true, end: true },
        { span: 12, top: false, start: true, end: true },
      ]);
    });
  });
});
