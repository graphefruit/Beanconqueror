/**
 * Only the given methods of a Capacitor plugin. A plugin proxy answers every
 * property, so Angular takes a provided proxy for a service and calls its
 * ngOnDestroy when the injector is destroyed, which the plugin rejects.
 */
export function pluginMethods<T extends object, K extends keyof T>(
  _plugin: T,
  ..._names: K[]
): Pick<T, K> {
  return Object.fromEntries(
    _names.map((name) => [
      name,
      (...args: unknown[]) =>
        (_plugin[name] as (...args: unknown[]) => unknown)(...args),
    ]),
  ) as Pick<T, K>;
}
