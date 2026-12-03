import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { BlobReader, ZipReader } from '@zip.js/zip.js';

import {
  DELETION_JOURNAL_STORAGE_KEY,
  DEVICE_STORAGE_KEY,
} from '../../classes/changeTracking/localStorageKeys';
import { UIAlert } from '../uiAlert';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIExportImportHelper } from '../uiExportImportHelper';
import { UIFileHelper } from '../uiFileHelper';
import { UIHelper } from '../uiHelper';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIStorage } from '../uiStorage';

function entries(prefix: string, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    config: { uuid: `${prefix}-${i}`, unix_timestamp: 1600000000 + i },
    note: `${prefix} ${i}`,
  }));
}

describe('UIExportImportHelper backup round trip', () => {
  let helper: UIExportImportHelper;
  let storedData: Record<string, unknown>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        UIExportImportHelper,
        {
          provide: UIStorage,
          useValue: { export: () => Promise.resolve(storedData) },
        },
        {
          provide: UIHelper,
          useValue: { cloneData: <T>(v: T): T => structuredClone(v) },
        },
        { provide: Platform, useValue: { is: () => false } },
        {
          provide: UILog,
          useValue: { log: () => undefined, error: () => undefined },
        },
        { provide: UISettingsStorage, useValue: {} },
        { provide: UIFileHelper, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UIBrewStorage, useValue: {} },
        { provide: ModalController, useValue: {} },
      ],
    });
    helper = TestBed.inject(UIExportImportHelper);
  });

  async function exportAndImport() {
    const zipBlob = await helper.buildExportZIP();
    const restored = await helper.getJSONFromZIPArrayBufferContent(
      await zipBlob.arrayBuffer(),
    );
    const reader = new ZipReader(new BlobReader(zipBlob));
    const fileNames = (await reader.getEntries()).map((e) => e.filename);
    await reader.close();
    return { restored, fileNames };
  }

  it('restores every brew, bean and barista brew of a large backup in the original order', async () => {
    storedData = {
      BREWS: entries('brew', 1203),
      BEANS: entries('bean', 501),
      BARISTAMODE_BREWS: entries('barista', 251),
      MILL: entries('mill', 3),
      SETTINGS: [{ language: 'en' }],
    };

    const { restored, fileNames } = await exportAndImport();

    expect(restored).toEqual(storedData);
    // Large collections are split across several files; a backup with only the main file would lose data.
    expect(fileNames.length).toBeGreaterThan(1);
  });

  it('keeps a small backup in a single file', async () => {
    storedData = {
      BREWS: entries('brew', 500),
      BEANS: entries('bean', 20),
      SETTINGS: [{ language: 'en' }],
    };

    const { restored, fileNames } = await exportAndImport();

    expect(restored).toEqual(storedData);
    expect(fileNames).toEqual(['Beanconqueror.json']);
  });

  it('leaves the values it was given as they are and copies none of them', async () => {
    const settings = {
      language: 'en',
      visualizer_password: 'secret',
      brew_by_weight_webhook: { bearerToken: 'token', url: 'https://x' },
    };
    const brews = entries('brew', 1203);
    const given: Record<string, any> = {
      BREWS: brews,
      BEANS: entries('bean', 2),
      SETTINGS: [settings],
      [DEVICE_STORAGE_KEY]: { id: 'device' },
      [DELETION_JOURNAL_STORAGE_KEY]: [{ uuid: 'gone' }],
    };
    const before = structuredClone(given);
    const cloneData = spyOn(TestBed.inject(UIHelper), 'cloneData');

    const zipBlob = await helper.buildExportZIP(given);

    expect(given).toEqual(before);
    expect(given.BREWS).toBe(brews);
    expect(given.SETTINGS[0]).toBe(settings);
    expect(cloneData).not.toHaveBeenCalled();
    const restored = await helper.getJSONFromZIPArrayBufferContent(
      await zipBlob.arrayBuffer(),
    );
    expect(restored).toEqual({
      BREWS: before.BREWS,
      BEANS: before.BEANS,
      SETTINGS: [
        {
          language: 'en',
          visualizer_password: '',
          brew_by_weight_webhook: { bearerToken: '', url: '' },
        },
      ],
    });
  });
});

describe('UIExportImportHelper last automatic backup', () => {
  function helperWith(stat: () => Promise<{ mtime?: number } | undefined>) {
    TestBed.configureTestingModule({
      providers: [
        UIExportImportHelper,
        { provide: UIStorage, useValue: {} },
        { provide: UIHelper, useValue: {} },
        { provide: Platform, useValue: { is: () => false } },
        { provide: UILog, useValue: {} },
        { provide: UISettingsStorage, useValue: {} },
        { provide: UIFileHelper, useValue: { statInternalFile: stat } },
        { provide: UIAlert, useValue: {} },
        { provide: UIBrewStorage, useValue: {} },
        { provide: ModalController, useValue: {} },
      ],
    });
    return TestBed.inject(UIExportImportHelper);
  }

  it('is the time of change of the backup file', async () => {
    const helper = helperWith(() => Promise.resolve({ mtime: 1234 }));
    expect(await helper.lastAutomaticBackupAt()).toBe(1234);
  });

  it('is unknown without a backup file', async () => {
    const helper = helperWith(() => Promise.resolve(undefined));
    expect(await helper.lastAutomaticBackupAt()).toBeUndefined();
  });
});
