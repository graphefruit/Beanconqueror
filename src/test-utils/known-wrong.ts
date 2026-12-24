type AddExpectationResult = (
  passed: boolean,
  data: unknown,
  isError?: boolean,
) => void;

/**
 * Jasmine records every expectation through this method of the running spec.
 * It is not part of the typed API, but the only place where the failures of
 * expect(), expectAsync() and fail() all pass through.
 */
const specPrototype = (
  jasmine as unknown as {
    Spec: { prototype: { addExpectationResult: AddExpectationResult } };
  }
).Spec.prototype;

/** What is right, in the words of each itKnownWrong() there is. */
const knownWrong = new Set<string>();

/**
 * Describes the right behaviour of the app where it is wrong today. The spec
 * passes while `assertions` fail, so the suite stays green and the right
 * behaviour stays written down and executable. Once they pass, the spec fails
 * and asks to turn it into an ordinary it(), so a fix cannot go unnoticed and
 * from then on guards the behaviour like any other spec.
 *
 * Only failed expectations count as "wrong today". An error thrown by the code
 * under test fails the spec, so a new crash cannot hide behind a known wrong
 * value; where throwing is the known wrong behaviour, say so with
 * expect(() => ...).not.toThrow(). What the claim starts from is checked in a
 * beforeEach(): in here, a failure of that would count as "wrong today" too.
 *
 * @param expectation the right behaviour, worded like the name of an it()
 * @param today what the app does instead
 */
export function itKnownWrong(
  expectation: string,
  today: string,
  assertions: () => void | Promise<void>,
): void {
  knownWrong.add(expectation);
  it(`${expectation} [known wrong: ${today}]`, async () => {
    if ((await failuresOf(assertions)) === 0) {
      fail(
        `"${expectation}" passes now: turn this itKnownWrong() into an ordinary it().`,
      );
    }
  });
}

/**
 * Stands in for a value that is wrong today in a spec about something else.
 * `expectation` is that of the itKnownWrong() in the same file that says what
 * is right. While there is one, any value will do; once it is an ordinary
 * it(), the placeholder fails until the right value is written in its place,
 * so a fix leaves no hole in the specs around it.
 */
export function wrongToday(
  expectation: string,
): jasmine.AsymmetricMatcher<unknown> {
  return {
    asymmetricMatch: () => knownWrong.has(expectation),
    jasmineToString: () =>
      knownWrong.has(expectation)
        ? `<wrong today: "${expectation}">`
        : `<the right value: no itKnownWrong() says "${expectation}">`,
  };
}

/** Runs `assertions` and counts their failures without reporting them. */
async function failuresOf(
  assertions: () => void | Promise<void>,
): Promise<number> {
  let failures = 0;
  const record = specPrototype.addExpectationResult;
  specPrototype.addExpectationResult = function (
    this: unknown,
    passed,
    data,
    isError,
  ) {
    if (passed || isError) {
      record.call(this, passed, data, isError);
    } else {
      failures++;
    }
  };
  try {
    await assertions();
  } finally {
    specPrototype.addExpectationResult = record;
  }
  return failures;
}
