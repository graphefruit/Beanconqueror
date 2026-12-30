import { discoverServices, wifiAddress } from '../local-network-plugin';

describe('wifiAddress', () => {
  it('asks the phone only in the app', async () => {
    const plugin = {
      wifiAddress: jasmine
        .createSpy('wifiAddress')
        .and.resolveTo({ address: '192.168.178.23' }),
    };

    expect(await wifiAddress(plugin, false)).toBeNull();
    expect(plugin.wifiAddress).not.toHaveBeenCalled();
    expect(await wifiAddress(plugin, true)).toBe('192.168.178.23');
  });

  it('has no address without a Wi-Fi or when the phone fails', async () => {
    const plugin = {
      wifiAddress: jasmine.createSpy('wifiAddress').and.resolveTo({}),
    };
    expect(await wifiAddress(plugin, true)).toBeNull();

    plugin.wifiAddress.and.rejectWith(new Error('not implemented'));
    expect(await wifiAddress(plugin, true)).toBeNull();
  });
});

describe('discoverServices', () => {
  function fakePlugin() {
    let emit: (service: { address: string }) => void = () => undefined;
    const remove = jasmine.createSpy('remove').and.resolveTo();
    const plugin = {
      addListener: jasmine
        .createSpy('addListener')
        .and.callFake((_event: string, listener: typeof emit) => {
          emit = listener;
          return Promise.resolve({ remove });
        }),
      findServices: jasmine.createSpy('findServices').and.callFake(() => {
        emit({ address: '192.168.1.40' });
        return Promise.resolve();
      }),
    };
    return { plugin, remove };
  }

  it('reports the addresses the phone finds, then stops listening', async () => {
    const { plugin, remove } = fakePlugin();
    const found: string[] = [];

    await discoverServices('_http._tcp', (ip) => found.push(ip), plugin, true);

    expect(plugin.findServices).toHaveBeenCalledOnceWith({
      type: '_http._tcp',
    });
    expect(found).toEqual(['192.168.1.40']);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('finds nothing in the browser or when the phone cannot search', async () => {
    const { plugin, remove } = fakePlugin();
    const onFound = jasmine.createSpy('onFound');

    await discoverServices('_http._tcp', onFound, plugin, false);
    expect(plugin.addListener).not.toHaveBeenCalled();

    plugin.findServices.and.rejectWith(new Error('no search'));
    await discoverServices('_http._tcp', onFound, plugin, true);
    expect(onFound).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
