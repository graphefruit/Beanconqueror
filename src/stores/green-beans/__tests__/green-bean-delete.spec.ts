import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { StorageClass } from '../../../classes/storageClass';
import GREEN_BEAN_TRACKING from '../../../data/tracking/greenBeanTracking';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIExportImportHelper } from '../../../services/uiExportImportHelper';
import { UIGreenBeanStorage } from '../../../services/uiGreenBeanStorage';
import { UIToast } from '../../../services/uiToast';
import { MemoryDatabase, uuidsOf } from '../../../test-utils/memory-database';
import { BeanStore } from '../../beans/bean.store';
import { DeleteChoice } from '../../delete-flow';
import { ChangeBackup } from '../../settings/change-backup';
import { SettingsCommands } from '../../settings/settings-commands';
import { GreenBeanActionRunner } from '../green-bean-action-runner';
import { GreenBeanCommands } from '../green-bean-commands';
import { GreenBeanDeleteCounts } from '../green-bean-rules';

type Entry = Record<string, unknown> & { config: { uuid: string } };

const entry = (uuid: string, fields: Record<string, unknown> = {}): Entry => ({
  config: { uuid, rev: 2 } as Entry['config'],
  ...fields,
});

const roasted = (uuid: string, greenBean: string, extra = {}) =>
  entry(uuid, {
    roastingDate: '2026-11-28T10:00:00.000Z',
    weight: 78,
    bean_roast_information: {
      bean_uuid: greenBean,
      roaster_machine: 'nano',
      green_bean_weight: 92,
    },
    ...extra,
  });

const STORAGES: Record<string, Type<StorageClass>> = {
  BEANS: UIBeanStorage,
  BREWS: UIBrewStorage,
  GREEN_BEANS: UIGreenBeanStorage,
};

/**
 * Deleting a green bean with the real collections on a database in memory:
 * three frozen portions of one roast, one roast of its own, the empty rest
 * of the frozen bag, their brews and a brew that keeps another bean.
 */
describe('deleting a green bean', () => {
  let database: MemoryDatabase;
  let storages: Record<string, StorageClass>;
  let steps: string[];
  let undo: boolean;
  let backup: boolean;
  let choice: DeleteChoice;
  let asked: GreenBeanDeleteCounts[];
  let showMessage: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let runner: GreenBeanActionRunner;
  /** While Undo is offered, before the time is up. */
  let whileUndo: () => Promise<void> | void;

  const seed = {
    GREEN_BEANS: [
      entry('kept'),
      entry('doomed', { name: 'Kenia' }),
      entry('fresh', { name: 'Peru' }),
    ],
    BEANS: [
      roasted('portion-1', 'doomed', { frozenGroupId: 'K1' }),
      roasted('portion-2', 'doomed', { frozenGroupId: 'K1' }),
      roasted('portion-3', 'doomed', { frozenGroupId: 'K1' }),
      roasted('rest', 'doomed', {
        weight: 0,
        bean_roast_information: { bean_uuid: 'doomed', green_bean_weight: 0 },
      }),
      roasted('single', 'doomed', {
        roastingDate: '2026-12-12T10:00:00.000Z',
      }),
      entry('bought'),
      roasted('other-roast', 'kept'),
    ],
    BREWS: [
      entry('brew-1', { bean: 'portion-1' }),
      entry('brew-2', { bean: 'single' }),
      entry('other', { bean: 'bought' }),
      entry('mixed', {
        bean: 'single',
        grind_weight: 18,
        bean_parts: [
          { bean: 'single', grind_weight: 9 },
          { bean: 'bought', grind_weight: 9 },
        ],
      }),
    ],
  };

  const kept = (key: keyof typeof seed, gone: string[]) =>
    uuidsOf(seed[key]).filter((uuid) => !gone.includes(uuid));

  beforeEach(async () => {
    database = new MemoryDatabase();
    steps = [];
    undo = false;
    backup = true;
    choice = 'delete';
    asked = [];
    whileUndo = () => undefined;
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    trackEvent = jasmine.createSpy('trackEvent');
    (
      StorageClass as unknown as { refusedWriteReported: boolean }
    ).refusedWriteReported = false;
    const alert = {
      showConfirm: () => {
        steps.push('asked by name');
        return Promise.resolve('YES');
      },
      showMessage,
      withLoadingSpinner: async <T>(work: () => Promise<T>) => work(),
    };
    const providers = database.providers();
    (UIAlert.getInstance as jasmine.Spy).and.returnValue(alert);
    TestBed.configureTestingModule({
      providers: [
        ...providers,
        { provide: UIAlert, useValue: alert },
        {
          provide: UIToast,
          useValue: {
            showUndoToast: async (
              key: string,
              params: Record<string, string>,
            ) => {
              steps.push(
                `undo ${key} ${params['name']}${params['along'] ?? ''}`,
              );
              await whileUndo();
              return undo;
            },
            announceUndone: () => steps.push('undone said'),
          },
        },
        { provide: UIAnalytics, useValue: { trackEvent } },
        {
          provide: ChangeBackup,
          useValue: {
            backupBeforeChange: () => {
              steps.push('backup');
              return Promise.resolve(backup);
            },
          },
        },
        { provide: SettingsCommands, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: UIExportImportHelper, useValue: {} },
        {
          provide: GreenBeanCommands,
          useValue: {
            archive: () => {
              steps.push('archived');
              return Promise.resolve(true);
            },
            unarchive: () => Promise.resolve(true),
          },
        },
        {
          provide: BeanStore,
          useValue: { entries: () => database.entries('BEANS') },
        },
      ],
    });
    storages = {};
    for (const [key, entries] of Object.entries(seed)) {
      database.values.set(key, entries);
      storages[key] = TestBed.inject(STORAGES[key]);
      await (
        storages[key] as StorageClass & { initializeStorage(): Promise<void> }
      ).initializeStorage();
    }
    runner = TestBed.inject(GreenBeanActionRunner);
  });

  const remove = (uuid = 'doomed', name = 'Kenia') =>
    runner.delete(
      { uuid, name },
      (counts) => {
        asked.push(counts);
        steps.push('asked');
        return Promise.resolve(choice);
      },
      (counts) => (counts.beans > 0 ? ` with ${counts.beans}` : ''),
      () => steps.push('hidden'),
    );

  it('names the roasted beans as the bean list shows them, their roasts and brews', async () => {
    choice = undefined;

    expect(await remove()).toBe('cancelled');

    // Three portions and a roast of its own; the empty rest is not counted.
    expect(asked).toEqual([{ beans: 4, roasts: 2, brews: 2, keptBrews: 1 }]);
    expect(steps).toEqual(['asked']);
    expect(database.set).not.toHaveBeenCalled();
  });

  it('archives instead, deleting nothing', async () => {
    choice = 'archive';

    expect(await remove()).toBe('archived');

    expect(steps).toEqual([
      'asked',
      'archived',
      'undo GREEN_BEAN_ARCHIVED_UNDO Kenia',
    ]);
    expect(database.uuids('GREEN_BEANS')).toEqual(uuidsOf(seed.GREEN_BEANS));
  });

  it('backs up first, hides it while Undo is offered, then deletes what goes along before it', async () => {
    whileUndo = () => {
      expect(database.writes('BEANS')).toBe(0);
    };

    expect(await remove()).toBe('deleted');

    expect(steps).toEqual([
      'asked',
      'backup',
      'hidden',
      'undo GREEN_BEAN_DELETED_UNDO Kenia with 4',
    ]);
    expect(trackEvent).toHaveBeenCalledOnceWith(
      GREEN_BEAN_TRACKING.TITLE,
      GREEN_BEAN_TRACKING.ACTIONS.DELETE,
    );
    const gone = ['portion-1', 'portion-2', 'portion-3', 'rest', 'single'];
    expect(database.uuids('GREEN_BEANS')).toEqual(['kept', 'fresh']);
    expect(database.uuids('BEANS')).toEqual(kept('BEANS', gone));
    expect(database.uuids('BREWS')).toEqual(['other', 'mixed']);
    // The brew of two beans keeps the other one.
    expect(
      database.entry<Entry & { bean: string }>('BREWS', 'mixed')?.bean,
    ).toBe('bought');
    expect(database.written().filter((key) => key in seed)).toEqual([
      'BREWS',
      'BEANS',
      'GREEN_BEANS',
    ]);
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('writes nothing when Undo is chosen', async () => {
    undo = true;

    expect(await remove()).toBe('undone');

    expect(steps).toEqual([
      'asked',
      'backup',
      'hidden',
      'undo GREEN_BEAN_DELETED_UNDO Kenia with 4',
      'undone said',
    ]);
    expect(runner.hidden().has('doomed')).toBeFalse();
    for (const key of Object.keys(seed) as (keyof typeof seed)[]) {
      expect(database.uuids(key)).withContext(key).toEqual(uuidsOf(seed[key]));
    }
  });

  it('deletes nothing when the backup failed', async () => {
    backup = false;

    expect(await remove()).toBe('failed');

    expect(steps).toEqual(['asked', 'backup']);
    expect(showMessage).toHaveBeenCalledOnceWith(
      'DELETE_BACKUP_FAILED',
      'CARE',
      undefined,
      true,
    );
    expect(database.set).not.toHaveBeenCalled();
  });

  it('keeps it when a brew with one of its beans came while Undo was offered', async () => {
    whileUndo = () => {
      database.values.set('BREWS', [
        ...database.entries<Entry>('BREWS'),
        entry('late', { bean: 'single' }),
      ]);
      return storages['BREWS'].reinitializeStorage();
    };

    expect(await remove()).toBe('cancelled');

    expect(showMessage).toHaveBeenCalledOnceWith(
      'DELETE_NEW_BREWS_KEPT',
      'CARE',
      undefined,
      true,
    );
    expect(database.uuids('GREEN_BEANS')).toEqual(uuidsOf(seed.GREEN_BEANS));
    expect(runner.hidden().size).toBe(0);
  });

  it('deletes one without roasts unasked, after a backup and with Undo', async () => {
    expect(await remove('fresh', 'Peru')).toBe('deleted');

    expect(asked).toEqual([]);
    expect(steps).toEqual([
      'backup',
      'hidden',
      'undo GREEN_BEAN_DELETED_UNDO Peru',
    ]);
    expect(database.uuids('GREEN_BEANS')).toEqual(['kept', 'doomed']);
    expect(database.uuids('BEANS')).toEqual(uuidsOf(seed.BEANS));
  });

  it('shows it again with one message and deletes nothing when the first collection could not be saved', async () => {
    database.failingWrites.add('BREWS');

    expect(await remove()).toBe('failed');

    expect(showMessage.calls.allArgs()).toEqual([
      ['STORAGE_SAVE_FAILED', undefined, undefined, true],
    ]);
    expect(runner.hidden().size).toBe(0);
    for (const key of Object.keys(seed) as (keyof typeof seed)[]) {
      expect(database.uuids(key)).withContext(key).toEqual(uuidsOf(seed[key]));
    }
  });
});
