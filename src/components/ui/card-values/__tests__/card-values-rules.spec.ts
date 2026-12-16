import { cardColumns, fullCells, valueParts } from '../card-values-rules';

describe('card values rules', () => {
  describe('cardColumns', () => {
    it('gives a phone card two columns at every width below 520 px', () => {
      // 320 pt, 390 pt and the Pixel 2 XL at 130 % (411 dp): content widths.
      expect(cardColumns(256, 1)).toBe(2);
      expect(cardColumns(326, 1)).toBe(2);
      expect(cardColumns(347, 1.3)).toBe(2);
      expect(cardColumns(519.9, 1)).toBe(2);
    });

    it('gives a card from 520 px three columns, whatever the text size below 200 %', () => {
      expect(cardColumns(520, 1)).toBe(3);
      expect(cardColumns(688, 1.3)).toBe(3);
      expect(cardColumns(720, 1.75)).toBe(3);
    });

    it('lists the values one below the other at 200 % text', () => {
      expect(cardColumns(256, 2)).toBe(1);
      expect(cardColumns(720, 2)).toBe(1);
      expect(cardColumns(326, 3.1)).toBe(1);
    });

    it('keeps two columns before the card is measured', () => {
      expect(cardColumns(0, 1)).toBe(2);
      expect(cardColumns(Number.NaN, Number.NaN)).toBe(2);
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

    it('takes no extra row for a list', () => {
      expect(fullCells([false, true, false], 1)).toEqual([false, true, false]);
    });

    it('has nothing to place without cells', () => {
      expect(fullCells([], 2)).toEqual([]);
    });
  });

  describe('valueParts', () => {
    it('parts a number from its unit', () => {
      expect(valueParts('18 g')).toEqual({ figure: '18', unit: 'g' });
      expect(valueParts('93 °C')).toEqual({ figure: '93', unit: '°C' });
      expect(valueParts('12 Tage')).toEqual({ figure: '12', unit: 'Tage' });
      expect(valueParts('1.000 g')).toEqual({ figure: '1.000', unit: 'g' });
      expect(valueParts('20,4 %')).toEqual({ figure: '20,4', unit: '%' });
      // As value-text writes them: a no-break space before the unit, a
      // narrow one between groups.
      expect(valueParts('18 g')).toEqual({ figure: '18', unit: 'g' });
      expect(valueParts('1 000 g')).toEqual({
        figure: '1 000',
        unit: 'g',
      });
    });

    it('keeps a number grouped by spaces whole', () => {
      expect(valueParts('1 000')).toEqual({ figure: '1 000', unit: '' });
      expect(valueParts('8/10')).toEqual({ figure: '8/10', unit: '' });
    });

    it('keeps a number without unit whole', () => {
      expect(valueParts('1:16')).toEqual({ figure: '1:16', unit: '' });
      expect(valueParts('0:27')).toEqual({ figure: '0:27', unit: '' });
      expect(valueParts('★ 4,5')).toEqual({ figure: '★ 4,5', unit: '' });
      expect(valueParts('–')).toEqual({ figure: '–', unit: '' });
      expect(valueParts('12.11.')).toEqual({ figure: '12.11.', unit: '' });
    });

    it('takes a value that does not start as a number for a text', () => {
      expect(valueParts('Comandante C40')).toBeUndefined();
      expect(valueParts('1Zpresso JX')).toBeUndefined();
      expect(valueParts('Kenia')).toBeUndefined();
      expect(valueParts('vor 3 Tagen')).toBeUndefined();
      expect(valueParts('')).toBeUndefined();
    });

    it('takes a number followed by words for a text', () => {
      expect(valueParts('3 Tassen Wasser von gestern')).toBeUndefined();
    });
  });
});
