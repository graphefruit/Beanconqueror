import { TestBed } from '@angular/core/testing';

import { Storage } from '@ionic/storage';

import { EventQueueService } from '../queueService/queue-service.service';
import { UILog } from '../uiLog';
import { UIStorage } from '../uiStorage';

describe('UIStorage', () => {
  let stored: Record<string, unknown>;
  let uiStorage: UIStorage;

  beforeEach(async () => {
    stored = {};
    const database = {
      get: async (_key: string) => structuredClone(stored[_key]),
      set: async (_key: string, _value: unknown) => {
        stored[_key] = structuredClone(_value);
      },
      remove: async (_key: string) => {
        delete stored[_key];
      },
      forEach: async (_fn: (_value: unknown, _key: string) => void) => {
        for (const key of Object.keys(stored)) {
          _fn(structuredClone(stored[key]), key);
        }
      },
    };
    TestBed.configureTestingModule({
      providers: [
        UIStorage,
        { provide: Storage, useValue: { create: async () => database } },
        {
          provide: EventQueueService,
          useValue: { dispatch: jasmine.createSpy('dispatch') },
        },
        {
          provide: UILog,
          useValue: jasmine.createSpyObj('UILog', ['log', 'error']),
        },
      ],
    });
    uiStorage = TestBed.inject(UIStorage);
  });

  it('removes the import note of 9.0 on start', async () => {
    stored['LAST_RESTORE'] = { last_restore_at: 1 };
    stored['BREWS'] = [{}];

    await uiStorage.init();

    expect('LAST_RESTORE' in stored).toBeFalse();
    expect(stored['BREWS']).toEqual([{}]);
  });

  it('keeps the credentials of the device when importing', async () => {
    await uiStorage.init();
    stored['SETTINGS'] = [
      { visualizer_password: 'secret', cloud_ai_api_key: 'key' },
    ];

    const result = await uiStorage.import({
      SETTINGS: [
        { visualizer_password: '', cloud_ai_api_key: '', language: 'de' },
      ],
    });

    expect(result).toEqual({ BACKUP: false });
    expect(stored['SETTINGS']).toEqual([
      {
        visualizer_password: 'secret',
        cloud_ai_api_key: 'key',
        language: 'de',
      },
    ]);
  });
});
