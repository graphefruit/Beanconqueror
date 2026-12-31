/**
 * A driver of a device whose calls the test answers. It is one of its class for whoever
 * asks, but was never made: what the test does not give is not there or knows nothing.
 */
export function driverDouble<T extends object>(
  kind: { readonly prototype: T },
  calls: Partial<Record<keyof T, unknown>>,
): T {
  return Object.assign(Object.create(kind.prototype) as T, calls);
}
