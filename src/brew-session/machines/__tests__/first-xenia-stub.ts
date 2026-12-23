import {
  OVERVIEW,
  SCRIPTS,
  SET_VALUES,
  XeniaStub,
} from '../../__tests__/xenia-stub';

/** The addresses of the first version of the interface, each with that of the second. */
const FIRST_VERSION: Readonly<Record<string, string>> = {
  '/overview': OVERVIEW,
  '/overview_single': SET_VALUES,
  '/scripts_list': SCRIPTS,
  '/execute_script': '/api/v2/scripts/execute',
  '/stop_script': '/api/v2/scripts/stop',
};

/** A Xenia with the first version of the interface, which knows no address of the second. */
export class FirstXeniaStub extends XeniaStub {
  public constructor(options: ConstructorParameters<typeof XeniaStub>[0] = {}) {
    super({ ...options, stored: { apiVersion: 'V1' } });
  }

  public override install(): void {
    super.install();
    // The spy, which is taken back at the end of the test, and this with it.
    const second = window.fetch.bind(window);
    window.fetch = (url, request) => {
      const { origin, pathname } = new URL(url as string);
      return second(origin + (FIRST_VERSION[pathname] ?? '/unknown'), request);
    };
  }
}
