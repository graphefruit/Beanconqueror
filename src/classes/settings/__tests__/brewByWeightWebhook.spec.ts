import { WEBHOOK_AUTH_TYPE_ENUM } from '../../../enums/settings/webhookAuthType';
import {
  buildWebhookHeaders,
  testBrewByWeightWebhook,
  triggerBrewByWeightWebhook,
} from '../brewByWeightWebhook';
import { Settings } from '../settings';

const URL_WITH_KEY = 'https://hooks.example.com/stop/secret-key-123';

describe('triggerBrewByWeightWebhook', () => {
  let fetchSpy: jasmine.Spy;
  let uiLog: { error: jasmine.Spy };

  function webhook() {
    const cfg = new Settings().brew_by_weight_webhook;
    cfg.active = true;
    cfg.url = ` ${URL_WITH_KEY} `;
    cfg.authType = WEBHOOK_AUTH_TYPE_ENUM.BEARER;
    cfg.bearerToken = 'token-456';
    return cfg;
  }

  beforeEach(() => {
    uiLog = { error: jasmine.createSpy('error') };
    // The network is the boundary; the plugins of the browser build use it.
    fetchSpy = spyOn(window, 'fetch');
  });

  it('calls the address with the credentials of the settings', async () => {
    const called = new Promise<void>((resolve) =>
      fetchSpy.and.callFake(() => {
        resolve();
        return Promise.resolve(new Response('', { status: 200 }));
      }),
    );

    triggerBrewByWeightWebhook(webhook(), uiLog);
    await called;

    const [url, options] = fetchSpy.calls.mostRecent().args as [
      string,
      RequestInit,
    ];
    expect(url).toContain(URL_WITH_KEY);
    expect(new Headers(options.headers).get('Authorization')).toBe(
      'Bearer token-456',
    );
    expect(uiLog.error).not.toHaveBeenCalled();
  });

  it('logs a failure without the address', async () => {
    const failed = new Promise<void>((resolve) =>
      uiLog.error.and.callFake(() => resolve()),
    );
    fetchSpy.and.rejectWith(new TypeError(`Failed to fetch ${URL_WITH_KEY}`));

    triggerBrewByWeightWebhook(webhook(), uiLog);
    await failed;

    expect(uiLog.error.calls.allArgs()).toEqual([
      ['Brew-by-weight webhook failed', 'TypeError'],
    ]);
  });

  describe('testing it', () => {
    it('resolves true when the address answers with success', async () => {
      fetchSpy.and.resolveTo(new Response(null, { status: 204 }));

      expect(await testBrewByWeightWebhook(webhook(), uiLog)).toEqual({
        ok: true,
      });
      expect(uiLog.error).not.toHaveBeenCalled();
    });

    it('fails on an error status and logs it without the address', async () => {
      fetchSpy.and.resolveTo(new Response('', { status: 404 }));

      expect(await testBrewByWeightWebhook(webhook(), uiLog)).toEqual({
        ok: false,
        status: 404,
      });
      expect(uiLog.error.calls.allArgs()).toEqual([
        ['Brew-by-weight webhook test failed', 'status 404'],
      ]);
    });

    it('fails when the address cannot be reached, logged without it', async () => {
      fetchSpy.and.rejectWith(new TypeError(`Failed to fetch ${URL_WITH_KEY}`));

      expect(await testBrewByWeightWebhook(webhook(), uiLog)).toEqual({
        ok: false,
      });
      expect(uiLog.error.calls.allArgs()).toEqual([
        ['Brew-by-weight webhook test failed', 'TypeError'],
      ]);
    });
  });
});

describe('buildWebhookHeaders', () => {
  function config(
    authType: WEBHOOK_AUTH_TYPE_ENUM,
    fields: Partial<Settings['brew_by_weight_webhook']> = {},
  ) {
    return Object.assign(new Settings().brew_by_weight_webhook, {
      authType,
      ...fields,
    });
  }

  it('sends no headers without authentication', () => {
    expect(
      buildWebhookHeaders(
        config(WEBHOOK_AUTH_TYPE_ENUM.NONE, { bearerToken: 'left-over' }),
      ),
    ).toEqual({});
  });

  it('sends no bearer header while the token is empty', () => {
    expect(
      buildWebhookHeaders(
        config(WEBHOOK_AUTH_TYPE_ENUM.BEARER, { bearerToken: '' }),
      ),
    ).toEqual({});
  });

  it('encodes user and password for basic authentication', () => {
    expect(
      buildWebhookHeaders(
        config(WEBHOOK_AUTH_TYPE_ENUM.BASIC, {
          basicUsername: 'barista',
          basicPassword: 'espresso',
        }),
      ),
    ).toEqual({ Authorization: `Basic ${btoa('barista:espresso')}` });
  });

  it('sends basic authentication with only a password', () => {
    expect(
      buildWebhookHeaders(
        config(WEBHOOK_AUTH_TYPE_ENUM.BASIC, {
          basicUsername: '',
          basicPassword: 'espresso',
        }),
      ),
    ).toEqual({ Authorization: `Basic ${btoa(':espresso')}` });
  });

  it('sends no basic header without user and password', () => {
    expect(
      buildWebhookHeaders(
        config(WEBHOOK_AUTH_TYPE_ENUM.BASIC, {
          basicUsername: '',
          basicPassword: '',
        }),
      ),
    ).toEqual({});
  });

  it('sends the custom header under its own name', () => {
    expect(
      buildWebhookHeaders(
        config(WEBHOOK_AUTH_TYPE_ENUM.HEADER, {
          customHeaderName: 'X-Api-Key',
          customHeaderValue: 'key-789',
        }),
      ),
    ).toEqual({ 'X-Api-Key': 'key-789' });
  });

  it('sends no custom header while its value is missing', () => {
    expect(
      buildWebhookHeaders(
        config(WEBHOOK_AUTH_TYPE_ENUM.HEADER, {
          customHeaderName: 'X-Api-Key',
          customHeaderValue: '',
        }),
      ),
    ).toEqual({});
  });
});
