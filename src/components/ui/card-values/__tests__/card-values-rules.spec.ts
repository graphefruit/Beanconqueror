import {
  fullAmong,
  fullCells,
  tooWide,
  valuesAsList,
} from '../card-values-rules';

describe('card values rules', () => {
  describe('valuesAsList', () => {
    it('keeps the grid up to below 200 % text, whatever the width', () => {
      expect(valuesAsList(1)).toBeFalse();
      expect(valuesAsList(1.3)).toBeFalse();
      expect(valuesAsList(1.75)).toBeFalse();
    });

    it('lists the values one below the other from 200 % text', () => {
      expect(valuesAsList(2)).toBeTrue();
      expect(valuesAsList(3.1)).toBeTrue();
    });
  });

  describe('fullAmong', () => {
    it('counts only the cells a form shows', () => {
      // A pair and its two parts: the form of the pair shows it alone.
      const pairShown = [true, false, false, true, true];
      const partsShown = [false, true, true, true, true];
      const wide = [false, false, false, false, false];
      expect(fullAmong(pairShown, wide, 2)).toEqual([
        false,
        false,
        false,
        false,
        true,
      ]);
      expect(fullAmong(partsShown, wide, 2)).toEqual([
        false,
        false,
        false,
        false,
        false,
      ]);
    });
  });

  describe('fullCells', () => {
    it('spans a single leftover cell over the full width', () => {
      expect(fullCells([false, false, false], 2)).toEqual([false, false, true]);
      expect(fullCells([false, false, false, false], 3)).toEqual([
        false,
        false,
        false,
        true,
      ]);
    });

    it('leaves two leftover cells of three columns in columns one and two', () => {
      expect(fullCells([false, false, false, false, false], 3)).toEqual([
        false,
        false,
        false,
        false,
        false,
      ]);
    });

    it('keeps a full row even', () => {
      expect(fullCells([false, false], 2)).toEqual([false, false]);
      expect(fullCells([false, false, false], 3)).toEqual([
        false,
        false,
        false,
      ]);
    });

    it('counts the leftovers between wide cells, which take a row of their own', () => {
      // rating, dose, grinder (wide), ratio, time, water (wide), TDS
      expect(
        fullCells([false, false, true, false, false, true, false], 2),
      ).toEqual([false, false, true, false, false, true, true]);
      expect(fullCells([false, true, false, false], 2)).toEqual([
        true,
        true,
        false,
        false,
      ]);
    });

    it('has nothing to place without cells', () => {
      expect(fullCells([], 2)).toEqual([]);
    });
  });

  describe('tooWide', () => {
    it('names the cells wider than a column, with half a pixel of rounding', () => {
      expect([
        ...tooWide(
          [
            { key: 'dose', natural: 60 },
            { key: 'vessel', natural: 240 },
            { key: 'ratio', natural: 157.4 },
            { key: 'time', natural: 157.6 },
          ],
          157,
        ),
      ]).toEqual(['vessel', 'time']);
    });

    it('names none without cells', () => {
      expect(tooWide([], 157).size).toBe(0);
    });
  });
});
