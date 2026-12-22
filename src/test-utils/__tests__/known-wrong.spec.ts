import { itKnownWrong, wrongToday } from '../known-wrong';

describe('itKnownWrong', () => {
  /** The name and body of the spec that `register` declares. */
  function declared(register: () => void): {
    name: string;
    body: () => Promise<void>;
  } {
    const realIt = window.it;
    let name = '';
    let body = (): Promise<void> => Promise.resolve();
    window.it = ((specName: string, specBody: () => Promise<void>) => {
      name = specName;
      body = specBody;
    }) as typeof window.it;
    try {
      register();
    } finally {
      window.it = realIt;
    }
    return { name, body };
  }

  beforeEach(() => spyOn(window, 'fail'));

  it('names the spec after the right behaviour and what happens today', () => {
    const { name } = declared(() =>
      itKnownWrong('keeps the bean', 'deletes it', () => undefined),
    );

    expect(name).toBe('keeps the bean [known wrong: deletes it]');
  });

  it('passes while an expectation fails', async () => {
    await declared(() =>
      itKnownWrong('adds up', 'is off by one', () => expect(1 + 1).toBe(3)),
    ).body();

    expect(window.fail).not.toHaveBeenCalled();
  });

  it('passes while an async expectation fails', async () => {
    await declared(() =>
      itKnownWrong('resolves', 'rejects', async () => {
        await expectAsync(Promise.reject(new Error('no'))).toBeResolved();
      }),
    ).body();

    expect(window.fail).not.toHaveBeenCalled();
  });

  it('passes while an expectation about a throw fails', async () => {
    await declared(() =>
      itKnownWrong('parses', 'throws', () =>
        expect(() => {
          throw new Error('broken');
        }).not.toThrow(),
      ),
    ).body();

    expect(window.fail).not.toHaveBeenCalled();
  });

  it('lets an unexpected error of the code under test fail the spec', async () => {
    await expectAsync(
      declared(() =>
        itKnownWrong('parses', 'returns the wrong value', () => {
          throw new Error('crash');
        }),
      ).body(),
    ).toBeRejectedWithError('crash');
  });

  it('fails once the expectations pass, asking for an ordinary it()', async () => {
    await declared(() =>
      itKnownWrong('adds up', 'is off by one', () => expect(1 + 1).toBe(2)),
    ).body();

    expect(window.fail).toHaveBeenCalledOnceWith(
      '"adds up" passes now: turn this itKnownWrong() into an ordinary it().',
    );
  });

  it('reports failures after it again', async () => {
    const spec = (
      jasmine as unknown as {
        Spec: { prototype: { addExpectationResult: unknown } };
      }
    ).Spec.prototype;
    const record = spec.addExpectationResult;

    await declared(() =>
      itKnownWrong('adds up', 'is off by one', () => expect(1).toBe(2)),
    ).body();

    expect(spec.addExpectationResult).toBe(record);
  });

  describe('with a placeholder for a value that is wrong today', () => {
    it('takes any value as long as a case says what is right', () => {
      declared(() => itKnownWrong('weighs', 'guesses', () => undefined));

      expect([18, Infinity]).toEqual([18, wrongToday('weighs')]);
      expect(wrongToday('weighs').jasmineToString?.(String)).toBe(
        '<wrong today: "weighs">',
      );
    });

    it('takes none once no case says so, and asks for the right value', () => {
      expect([18, 36]).not.toEqual([18, wrongToday('grinds')]);
      expect(wrongToday('grinds').jasmineToString?.(String)).toBe(
        '<the right value: no itKnownWrong() says "grinds">',
      );
    });
  });
});
