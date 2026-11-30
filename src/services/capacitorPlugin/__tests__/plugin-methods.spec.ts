import {
  createEnvironmentInjector,
  EnvironmentInjector,
  InjectionToken,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { pluginMethods } from '../plugin-methods';

interface Plugin {
  isEnabled(): Promise<{ value: boolean }>;
  speak(_options: { value: string }): Promise<void>;
}

describe('pluginMethods', () => {
  /** Answers every property like a Capacitor plugin proxy and records calls. */
  function pluginProxy(calls: string[]): Plugin {
    return new Proxy({} as Plugin, {
      get:
        (_target, prop) =>
        (...args: unknown[]) => {
          calls.push(`${String(prop)}(${JSON.stringify(args)})`);
          return Promise.resolve({ value: true });
        },
    });
  }

  function provide(plugin: () => object): EnvironmentInjector {
    const token = new InjectionToken<object>('PLUGIN');
    const injector = createEnvironmentInjector(
      [{ provide: token, useFactory: plugin }],
      TestBed.inject(EnvironmentInjector),
    );
    injector.get(token);
    return injector;
  }

  it('calls no plugin method when its injector is destroyed', () => {
    const calls: string[] = [];
    const plugin = pluginProxy(calls);

    provide(() => pluginMethods(plugin, 'isEnabled', 'speak')).destroy();

    expect(calls).toEqual([]);
  });

  it('is needed, because Angular destroys a provided plugin proxy', () => {
    const calls: string[] = [];
    const plugin = pluginProxy(calls);

    provide(() => plugin).destroy();

    expect(calls).toEqual(['ngOnDestroy([])']);
  });

  it('passes calls and results through to the plugin', async () => {
    const calls: string[] = [];
    const methods = pluginMethods(pluginProxy(calls), 'isEnabled', 'speak');

    await expectAsync(methods.isEnabled()).toBeResolvedTo({ value: true });
    await methods.speak({ value: 'Hello' });

    expect(calls).toEqual(['isEnabled([])', 'speak([{"value":"Hello"}])']);
    expect(Object.keys(methods)).toEqual(['isEnabled', 'speak']);
  });
});
