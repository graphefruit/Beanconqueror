import { unwrappedYear } from '../unwrapped-visibility-rules';

describe('unwrapped visibility rules', () => {
  const cases: [string, Date, boolean, number | undefined][] = [
    [
      'hides it in November',
      new Date(2026, 10, 30, 23, 59, 59),
      true,
      undefined,
    ],
    [
      'offers the year from the start of December',
      new Date(2026, 11, 1),
      true,
      2026,
    ],
    [
      'hides it in December without data',
      new Date(2026, 11, 15),
      false,
      undefined,
    ],
    [
      'offers the year before at the start of January',
      new Date(2027, 0, 1),
      true,
      2026,
    ],
    [
      'offers it through the end of January',
      new Date(2027, 0, 31, 23, 59, 59),
      true,
      2026,
    ],
    [
      'hides it in January without data',
      new Date(2027, 0, 15),
      false,
      undefined,
    ],
    ['hides it again in February', new Date(2027, 1, 1), true, undefined],
    ['offers the next year in its December', new Date(2027, 11, 1), true, 2027],
  ];

  for (const [name, now, hasData, expected] of cases) {
    it(name, () => {
      const hasDataInYear = jasmine
        .createSpy('hasDataInYear')
        .and.returnValue(hasData);

      expect(unwrappedYear({ forced: false, now, hasDataInYear })).toBe(
        expected,
      );
    });
  }

  it('asks for the data of the recap year only inside the window', () => {
    const hasDataInYear = jasmine
      .createSpy('hasDataInYear')
      .and.returnValue(true);

    unwrappedYear({ forced: false, now: new Date(2026, 5, 1), hasDataInYear });
    expect(hasDataInYear).not.toHaveBeenCalled();

    unwrappedYear({ forced: false, now: new Date(2027, 0, 3), hasDataInYear });
    expect(hasDataInYear).toHaveBeenCalledOnceWith(2026);
  });

  it('stays away for the year that was opened or hidden, not for the next', () => {
    const hasDataInYear = () => true;

    expect(
      unwrappedYear({
        forced: false,
        now: new Date(2027, 0, 3),
        hiddenYear: 2026,
        hasDataInYear,
      }),
    ).toBeUndefined();
    expect(
      unwrappedYear({
        forced: false,
        now: new Date(2027, 11, 3),
        hiddenYear: 2026,
        hasDataInYear,
      }),
    ).toBe(2027);
  });

  it('offers it when forced, without asking for data, until it is hidden', () => {
    const hasDataInYear = jasmine
      .createSpy('hasDataInYear')
      .and.returnValue(false);

    expect(
      unwrappedYear({ forced: true, now: new Date(2026, 5, 1), hasDataInYear }),
    ).toBe(2026);
    expect(
      unwrappedYear({ forced: true, now: new Date(2027, 0, 9), hasDataInYear }),
    ).toBe(2026);
    expect(
      unwrappedYear({
        forced: true,
        now: new Date(2027, 0, 9),
        hiddenYear: 2026,
        hasDataInYear,
      }),
    ).toBeUndefined();
    expect(hasDataInYear).not.toHaveBeenCalled();
  });
});
