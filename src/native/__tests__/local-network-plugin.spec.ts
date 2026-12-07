import { wifiAddress } from '../local-network-plugin';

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
