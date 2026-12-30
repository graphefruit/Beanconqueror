import {
  CapacitorHttp,
  HttpOptions,
  HttpResponse,
  WebPlugin,
} from '@capacitor/core';

/**
 * Notes down the options of each request the app makes through CapacitorHttp.
 * On the web they go through fetch(), which is told nothing of their time
 * limits. A spy on CapacitorHttp is never called: it is a proxy that makes its
 * methods anew for each call. So the implementation behind it is asked for
 * itself, through a method that all plugins have for that moment.
 */
export async function spyOnHttpRequests(): Promise<
  jasmine.Spy<(options: HttpOptions) => Promise<HttpResponse>>
> {
  const anyPlugin = WebPlugin.prototype as { itself?: () => unknown };
  anyPlugin.itself = function (this: unknown) {
    return this;
  };
  const proxy = CapacitorHttp as unknown as {
    itself(): Promise<typeof CapacitorHttp>;
  };
  const plugin = await proxy.itself();
  delete anyPlugin.itself;
  return spyOn(plugin, 'request').and.callThrough();
}
