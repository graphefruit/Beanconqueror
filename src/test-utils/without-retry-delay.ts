/**
 * UIStorage waits 100 ms before it reads again, up to 20 times; the tests
 * do not wait. `_second` tells how many ms a second takes in which the start
 * waits for an answer of the database.
 */
export function withoutRetryDelay(_second?: () => number): void {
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
    return original(_handler, _ms === 1_000 && _second ? _second() : _ms);
  }) as typeof window.setTimeout);
}
