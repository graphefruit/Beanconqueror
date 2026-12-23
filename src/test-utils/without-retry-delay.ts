/**
 * UIStorage waits 100 ms before it reads again, up to 20 times; the tests
 * do not wait. `_answerLimit` tells how long, in ms, the start waits for an
 * answer of the database instead of 15 s, or 3 s for each of its questions
 * about one that failed.
 */
export function withoutRetryDelay(_answerLimit?: () => number): void {
  const original = window.setTimeout.bind(window) as (
    _handler: () => void,
    _ms?: number,
  ) => number;
  spyOn(window, 'setTimeout').and.callFake(((
    _handler: () => void,
    _ms?: number,
  ) => {
    if (_ms === 100) {
      _handler();
      return 0;
    }
    return original(
      _handler,
      (_ms === 15_000 || _ms === 3_000) && _answerLimit ? _answerLimit() : _ms,
    );
  }) as typeof window.setTimeout);
}
