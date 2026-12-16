import { showUnwrapped, UNWRAPPED_YEAR } from '../unwrapped-visibility-rules';

describe('unwrapped visibility rules', () => {
  const cases: [string, Date, boolean, boolean][] = [
    ['hides it in November', new Date(2026, 10, 30, 23, 59, 59), true, false],
    ['shows it from the start of December', new Date(2026, 11, 1), true, true],
    ['hides it in December without data', new Date(2026, 11, 15), false, false],
    ['shows it at the start of January', new Date(2027, 0, 1), true, true],
    [
      'shows it through the end of January',
      new Date(2027, 0, 31, 23, 59, 59),
      true,
      true,
    ],
    ['hides it in January without data', new Date(2027, 0, 15), false, false],
    ['hides it again in February', new Date(2027, 1, 1), true, false],
    [
      'hides it in January of the same year',
      new Date(2026, 0, 15),
      true,
      false,
    ],
    [
      'hides it in December of the next year',
      new Date(2027, 11, 1),
      true,
      false,
    ],
  ];

  for (const [name, now, hasData, expected] of cases) {
    it(name, () => {
      const hasDataInYear = jasmine
        .createSpy('hasDataInYear')
        .and.returnValue(hasData);

      expect(showUnwrapped({ forced: false, now, hasDataInYear })).toBe(
        expected,
      );
    });
  }

  it('asks for the data of the recap year only inside the window', () => {
    const hasDataInYear = jasmine
      .createSpy('hasDataInYear')
      .and.returnValue(true);

    showUnwrapped({ forced: false, now: new Date(2026, 5, 1), hasDataInYear });
    expect(hasDataInYear).not.toHaveBeenCalled();

    showUnwrapped({ forced: false, now: new Date(2026, 11, 1), hasDataInYear });
    expect(hasDataInYear).toHaveBeenCalledOnceWith(UNWRAPPED_YEAR);
  });

  it('shows it when forced, without asking for data', () => {
    const hasDataInYear = jasmine
      .createSpy('hasDataInYear')
      .and.returnValue(false);

    expect(
      showUnwrapped({ forced: true, now: new Date(2026, 5, 1), hasDataInYear }),
    ).toBeTrue();
    expect(hasDataInYear).not.toHaveBeenCalled();
  });
});
