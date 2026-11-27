import { withDeviceSecrets } from '../settingsSecrets';

describe('withDeviceSecrets', () => {
  const device = {
    visualizer_username: 'user',
    visualizer_password: 'secret',
    visualizer_url: 'https://visualizer.example/',
    cloud_ai_api_key: 'key',
    cloud_ai_base_url: 'https://ai.example/',
    brew_by_weight_webhook: {
      url: 'https://hook.example/',
      bearerToken: 'token',
      basicUsername: 'hook-user',
      basicPassword: 'hook-secret',
      customHeaderValue: 'header',
    },
  };

  it('fills the credentials a 9.0 file holds empty', () => {
    const imported = {
      BREWS: [],
      SETTINGS: [
        {
          language: 'de',
          visualizer_username: '',
          visualizer_password: '',
          visualizer_url: '',
          cloud_ai_api_key: '',
          cloud_ai_base_url: '',
          brew_by_weight_webhook: {
            active: true,
            url: '',
            bearerToken: '',
            basicUsername: '',
            basicPassword: '',
            customHeaderValue: '',
          },
        },
      ],
    };
    const result = withDeviceSecrets(imported, device);
    expect(result.SETTINGS[0]).toEqual({
      language: 'de',
      ...device,
      brew_by_weight_webhook: {
        active: true,
        ...device.brew_by_weight_webhook,
      },
    });
    expect(imported.SETTINGS[0].visualizer_password).toBe('');
  });

  it('keeps credentials the file holds', () => {
    const imported = { SETTINGS: [{ cloud_ai_api_key: 'from-file' }] };
    expect(
      withDeviceSecrets(imported, device).SETTINGS[0].cloud_ai_api_key,
    ).toBe('from-file');
  });

  it('keeps the webhook of the device when the file holds none', () => {
    const imported: { SETTINGS: Record<string, unknown>[] } = {
      SETTINGS: [{ language: 'de' }],
    };
    expect(
      withDeviceSecrets(imported, device).SETTINGS[0].brew_by_weight_webhook,
    ).toEqual(device.brew_by_weight_webhook);
  });

  it('leaves data without settings alone', () => {
    const imported = { BREWS: [] };
    expect(withDeviceSecrets(imported, device)).toBe(imported);
    expect(withDeviceSecrets(imported, undefined)).toBe(imported);
  });
});
