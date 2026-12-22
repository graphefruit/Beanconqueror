/**
 * UIStorage waits 100 ms before it reads again, up to 20 times; the tests
 * do not wait.
 */
export function withoutRetryDelay(): void {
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
    return original(_handler, _ms);
  }) as typeof window.setTimeout);
}
