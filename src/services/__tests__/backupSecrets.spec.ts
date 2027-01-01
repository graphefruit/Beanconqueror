import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';
import { Storage } from '@ionic/storage';

import { EXPERIENCE_MODE_ENUM } from '../../enums/settings/experienceMode';
import { WEBHOOK_AUTH_TYPE_ENUM } from '../../enums/settings/webhookAuthType';
import { EventQueueService } from '../queueService/queue-service.service';
import { UIAlert } from '../uiAlert';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIExportImportHelper } from '../uiExportImportHelper';
import { UIFileHelper } from '../uiFileHelper';
import { UIHelper } from '../uiHelper';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIStorage } from '../uiStorage';

function settingsWithSecrets(prefix: string) {
  return {
    language: 'de',
    user: {
      experience_mode: EXPERIENCE_MODE_ENUM.ADVANCED,
      nickname: '',
      whats_new_seen: '',
      mode_hint_pending: false,
    },
    currency: 'CHF',
    visualizer_active: true,
    visualizer_url: 'https://visualizer.coffee/',
    visualizer_username: `${prefix}-visualizer-user`,
    visualizer_password: `${prefix}-visualizer-password`,
    cloud_ai_api_key: `${prefix}-ai-key`,
    cloud_ai_model: 'some-model',
    cloud_ai_base_url: 'https://ai.example.com',
    brew_by_weight_webhook: {
      active: true,
      url: `https://webhook.example.com/${prefix}-stop`,
      authType: WEBHOOK_AUTH_TYPE_ENUM.BASIC,
      bearerToken: `${prefix}-bearer`,
      basicUsername: `${prefix}-basic-user`,
      basicPassword: `${prefix}-basic-password`,
      customHeaderName: 'X-Api-Key',
      customHeaderValue: `${prefix}-header-value`,
      defaultTargetWeight: 36,
      predictiveMode: true,
      learnedLagTime: 0.7,
    },
  };
}

function withEmptySecrets(settings: ReturnType<typeof settingsWithSecrets>) {
  return {
    ...settings,
    visualizer_username: '',
    visualizer_password: '',
    visualizer_url: '',
    cloud_ai_api_key: '',
    cloud_ai_base_url: '',
    brew_by_weight_webhook: {
      ...settings.brew_by_weight_webhook,
      url: '',
      bearerToken: '',
      basicUsername: '',
      basicPassword: '',
      customHeaderValue: '',
    },
  };
}

/** Behaves like IndexedDB: values are copied when written and read. */
function createDeviceDatabase(initial: Record<string, unknown>) {
  const data = new Map<string, unknown>(
    Object.entries(structuredClone(initial)),
  );
  return {
    data,
    database: {
      set: (key: string, value: unknown) => {
        data.set(key, structuredClone(value));
        return Promise.resolve();
      },
      get: (key: string) => Promise.resolve(structuredClone(data.get(key))),
      forEach: (cb: (value: unknown, key: string, i: number) => void) => {
        let i = 0;
        for (const [key, value] of data) {
          cb(structuredClone(value), key, i++);
        }
        return Promise.resolve();
      },
    },
  };
}

function configure(storage: object) {
  TestBed.configureTestingModule({
    providers: [
      UIExportImportHelper,
      UIStorage,
      {
        provide: Storage,
        useValue: { create: () => Promise.resolve(storage) },
      },
      { provide: EventQueueService, useValue: { dispatch: () => undefined } },
      {
        provide: UIHelper,
        useValue: { cloneData: <T>(v: T): T => structuredClone(v) },
      },
      { provide: Platform, useValue: { is: () => false } },
      {
        provide: UILog,
        useValue: {
          log: () => undefined,
          error: () => undefined,
          debug: () => undefined,
        },
      },
      { provide: UISettingsStorage, useValue: {} },
      { provide: UIFileHelper, useValue: {} },
      { provide: UIAlert, useValue: {} },
      { provide: UIBrewStorage, useValue: {} },
      { provide: ModalController, useValue: {} },
    ],
  });
}

async function readBackup(
  helper: UIExportImportHelper,
  zip: Blob,
): Promise<any> {
  return await helper.getJSONFromZIPArrayBufferContent(await zip.arrayBuffer());
}

describe('Backup and export without credentials', () => {
  it('writes no credentials into the backup and leaves the live settings untouched', async () => {
    const liveSettings = settingsWithSecrets('device');
    const liveData = { SETTINGS: [liveSettings], BREWS: [] };
    // The export source is handed out without copying, so any change to it
    // would show up on the live object.
    configure({});
    TestBed.overrideProvider(UIStorage, {
      useValue: { export: () => Promise.resolve(liveData) },
    });
    const helper = TestBed.inject(UIExportImportHelper);

    const restored = await readBackup(helper, await helper.buildExportZIP());

    const exported = restored.SETTINGS[0];
    expect(exported.visualizer_username).toBe('');
    expect(exported.visualizer_password).toBe('');
    expect(exported.visualizer_url).toBe('');
    expect(exported.cloud_ai_api_key).toBe('');
    expect(exported.cloud_ai_base_url).toBe('');
    expect(exported.brew_by_weight_webhook.url).toBe('');
    expect(exported.brew_by_weight_webhook.bearerToken).toBe('');
    expect(exported.brew_by_weight_webhook.basicUsername).toBe('');
    expect(exported.brew_by_weight_webhook.basicPassword).toBe('');
    expect(exported.brew_by_weight_webhook.customHeaderValue).toBe('');
    expect(JSON.stringify(restored)).not.toContain('device-');

    // Every other setting survives the round trip unchanged.
    expect(exported).toEqual(withEmptySecrets(settingsWithSecrets('device')));
    expect(liveSettings).toEqual(settingsWithSecrets('device'));
  });

  it('keeps the credentials of the device when the backup has none', async () => {
    const device = createDeviceDatabase({
      SETTINGS: [settingsWithSecrets('device')],
    });
    configure(device.database);
    const uiStorage = TestBed.inject(UIStorage);
    await uiStorage.init();

    const backup = withEmptySecrets(settingsWithSecrets('device'));
    backup.language = 'en';
    backup.brew_by_weight_webhook.defaultTargetWeight = 40;
    const result = await uiStorage.import({ SETTINGS: [backup], BREWS: [] });

    expect(result).toEqual({ BACKUP: false });
    const stored = (device.data.get('SETTINGS') as any[])[0];
    expect(stored).toEqual({
      ...settingsWithSecrets('device'),
      language: 'en',
      // An import ends the welcome.
      welcome_page_showed: true,
      brew_by_weight_webhook: {
        ...settingsWithSecrets('device').brew_by_weight_webhook,
        defaultTargetWeight: 40,
      },
    });
  });

  it('keeps them also when another collection cannot be read, so nothing is saved before the import', async () => {
    const device = createDeviceDatabase({
      SETTINGS: [settingsWithSecrets('device')],
    });
    configure({
      ...device.database,
      remove: () => Promise.resolve(),
      forEach: () => Promise.reject(new Error('damaged')),
    });
    const uiStorage = TestBed.inject(UIStorage);
    await uiStorage.init();

    const result = await uiStorage.import(
      {
        SETTINGS: [withEmptySecrets(settingsWithSecrets('device'))],
        BREWS: [],
      },
      'import',
      undefined,
      true,
    );

    expect(result).toEqual({ BACKUP: false });
    expect(device.data.get('SETTINGS')).toEqual([
      jasmine.objectContaining(settingsWithSecrets('device')),
    ]);
  });

  it('still takes over the credentials contained in an older backup', async () => {
    const device = createDeviceDatabase({
      SETTINGS: [settingsWithSecrets('device')],
    });
    configure(device.database);
    const uiStorage = TestBed.inject(UIStorage);
    await uiStorage.init();

    await uiStorage.import({ SETTINGS: [settingsWithSecrets('old-backup')] });

    expect((device.data.get('SETTINGS') as any[])[0]).toEqual({
      ...settingsWithSecrets('old-backup'),
      welcome_page_showed: true,
    });
  });

  it('moves all other settings to a new device and keeps its credentials', async () => {
    const oldDevice = createDeviceDatabase({
      SETTINGS: [settingsWithSecrets('old')],
      BREWS: [{ config: { uuid: 'brew-1' } }],
    });
    configure(oldDevice.database);
    const oldStorage = TestBed.inject(UIStorage);
    await oldStorage.init();
    const zip = await TestBed.inject(UIExportImportHelper).buildExportZIP();

    TestBed.resetTestingModule();
    const newDevice = createDeviceDatabase({
      SETTINGS: [settingsWithSecrets('new')],
    });
    configure(newDevice.database);
    const helper = TestBed.inject(UIExportImportHelper);
    const newStorage = TestBed.inject(UIStorage);
    await newStorage.init();
    await newStorage.import(await readBackup(helper, zip));

    const expected = settingsWithSecrets('old');
    const fromNewDevice = settingsWithSecrets('new');
    expect((newDevice.data.get('SETTINGS') as any[])[0]).toEqual({
      ...expected,
      welcome_page_showed: true,
      visualizer_username: fromNewDevice.visualizer_username,
      visualizer_password: fromNewDevice.visualizer_password,
      cloud_ai_api_key: fromNewDevice.cloud_ai_api_key,
      brew_by_weight_webhook: {
        ...expected.brew_by_weight_webhook,
        url: fromNewDevice.brew_by_weight_webhook.url,
        bearerToken: fromNewDevice.brew_by_weight_webhook.bearerToken,
        basicUsername: fromNewDevice.brew_by_weight_webhook.basicUsername,
        basicPassword: fromNewDevice.brew_by_weight_webhook.basicPassword,
        customHeaderValue:
          fromNewDevice.brew_by_weight_webhook.customHeaderValue,
      },
    });
    // Missing change info is filled in as unknown on import.
    expect(newDevice.data.get('BREWS')).toEqual([
      {
        config: {
          uuid: 'brew-1',
          created_at: 0,
          updated_at: 0,
          rev: 0,
          updated_by: '',
        },
      },
    ]);
    // The old device itself still holds its credentials.
    expect((oldDevice.data.get('SETTINGS') as any[])[0]).toEqual(
      settingsWithSecrets('old'),
    );
  });

  it('restores the webhook on a device without one, but without its address', async () => {
    const oldDevice = createDeviceDatabase({
      SETTINGS: [settingsWithSecrets('old')],
    });
    configure(oldDevice.database);
    await TestBed.inject(UIStorage).init();
    const zip = await TestBed.inject(UIExportImportHelper).buildExportZIP();

    TestBed.resetTestingModule();
    const newDevice = createDeviceDatabase({});
    configure(newDevice.database);
    const newStorage = TestBed.inject(UIStorage);
    await newStorage.init();
    await newStorage.import(
      await readBackup(TestBed.inject(UIExportImportHelper), zip),
    );

    const webhook = (newDevice.data.get('SETTINGS') as any[])[0]
      .brew_by_weight_webhook;
    expect(webhook).toEqual(
      withEmptySecrets(settingsWithSecrets('old')).brew_by_weight_webhook,
    );
    // The brew form only calls a webhook that has an address.
    expect(webhook.url).toBe('');
  });

  it('keeps the Bluetooth devices this phone knows next to those of the backup', async () => {
    const scale = (id: string, label: string) => ({
      kind: 'SCALE',
      type: 'LUNAR',
      id,
      name: 'LUNAR-123',
      label,
      last_connected: 100,
      platform: 'android',
    });
    const device = createDeviceDatabase({
      SETTINGS: [
        {
          ...settingsWithSecrets('device'),
          scale_id: 'PHONE',
          known_bluetooth_devices: [scale('PHONE', 'Kitchen')],
        },
      ],
    });
    configure(device.database);
    const uiStorage = TestBed.inject(UIStorage);
    await uiStorage.init();

    await uiStorage.import({
      SETTINGS: [
        {
          ...settingsWithSecrets('device'),
          scale_id: 'BACKUP',
          known_bluetooth_devices: [scale('BACKUP', '')],
        },
      ],
    });

    const stored = (device.data.get('SETTINGS') as any[])[0];
    // The device in use is the one of the backup, as every other setting.
    expect(stored.scale_id).toBe('BACKUP');
    expect(stored.known_bluetooth_devices).toEqual([
      scale('PHONE', 'Kitchen'),
      scale('BACKUP', ''),
    ]);
  });
  it('keeps the scale roles of this phone on import, the scale in use follows them', async () => {
    const scale = (id: string) => ({
      kind: 'SCALE',
      type: 'LUNAR',
      id,
      name: 'LUNAR-' + id,
      label: '',
      last_connected: 100,
      platform: 'android',
    });
    const device = createDeviceDatabase({
      SETTINGS: [
        {
          ...settingsWithSecrets('device'),
          scale_id: 'E',
          known_bluetooth_devices: [scale('E'), scale('F')],
          scale_setups: [
            { id: 'E', role: 'espresso' },
            { id: 'F', role: 'filter' },
          ],
        },
      ],
    });
    configure(device.database);
    const uiStorage = TestBed.inject(UIStorage);
    await uiStorage.init();

    // The backup holds the same scales with the espresso role on the other one.
    await uiStorage.import({
      SETTINGS: [
        {
          ...settingsWithSecrets('device'),
          scale_id: 'F',
          known_bluetooth_devices: [scale('E'), scale('F')],
          scale_setups: [
            { id: 'F', role: 'espresso' },
            { id: 'E', role: 'filter' },
          ],
        },
      ],
    });

    const stored = (
      device.data.get('SETTINGS') as Record<string, unknown>[]
    )[0];
    expect(stored.scale_setups).toEqual([
      { id: 'E', role: 'espresso' },
      { id: 'F', role: 'filter' },
    ]);
    expect(stored.scale_id).toBe('E');
  });

  it('keeps the second scale for the drink of this phone on import', async () => {
    const scale = (id: string) => ({
      kind: 'SCALE',
      type: 'LUNAR',
      id,
      name: 'LUNAR-' + id,
      label: '',
      last_connected: 100,
      platform: '',
    });
    const settings = (drinkScale: string, ...ids: string[]) => ({
      ...settingsWithSecrets('device'),
      scale_id: 'E',
      known_bluetooth_devices: ['E', ...ids].map(scale),
      drink_scale: { id: drinkScale },
    });
    const device = createDeviceDatabase({ SETTINGS: [settings('F', 'F')] });
    configure(device.database);
    const uiStorage = TestBed.inject(UIStorage);
    await uiStorage.init();
    const stored = () =>
      (device.data.get('SETTINGS') as Record<string, unknown>[])[0];

    await uiStorage.import({ SETTINGS: [settings('G', 'G')] });
    expect(stored().drink_scale).toEqual({ id: 'F' });
  });
});
