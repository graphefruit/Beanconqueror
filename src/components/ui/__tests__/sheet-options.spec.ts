import { bqSheetOptions, SHEET_CLASS } from '../sheet-options';

describe('bqSheetOptions', () => {
  it('opens a sheet from the bottom on phones', () => {
    expect(bqSheetOptions(false)).toEqual({
      cssClass: SHEET_CLASS,
      breakpoints: [0, 1],
      initialBreakpoint: 1,
    });
  });

  it('opens a centred dialog without breakpoints on tablets', () => {
    expect(bqSheetOptions(true)).toEqual({ cssClass: SHEET_CLASS });
  });
});
