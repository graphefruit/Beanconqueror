import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import { DeletionJournalService } from '../../services/deletionJournal/deletion-journal.service';
import { DeviceIdentityService } from '../../services/deviceIdentity/device-identity.service';
import { UIAlert } from '../../services/uiAlert';
import { UIBeanStorage } from '../../services/uiBeanStorage';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UILog } from '../../services/uiLog';
import { UIStorage } from '../../services/uiStorage';
import { StoreHub } from '../../stores/core/store-hub';
import {
  createMockTranslateService,
  createMockUIAlert,
  createMockUILog,
} from '../../test-utils';
import { Bean } from '../bean/bean';
import { Brew } from '../brew/brew';
import { StorageClass } from '../storageClass';

class TestStorage extends StorageClass {
  public constructor() {
    super('TEST_DB');
  }

  public setEntries(entries: any[]): void {
    this.storedData = entries;
  }
}

class NamedTestStorage extends StorageClass {
  public constructor(_dbPath: string) {
    super(_dbPath);
  }

  public setEntries(entries: any[]): void {
    this.storedData = entries;
  }
}

class ThrowingPreparationStorage extends TestStorage {
  protected override prepareEntryForStorage(_entry: any): any {
    throw new Error('prepare failed');
  }
}

/** A collection takes no write before its stored entries were read. */
async function read<T extends StorageClass>(_storage: T): Promise<T> {
  await _storage.initializeStorage();
  return _storage;
}

async function expectSettled<T>(promise: Promise<T>): Promise<T> {
  const pending = Symbol('pending');
  const result = await Promise.race([
    promise,
    new Promise<typeof pending>((resolve) => {
      setTimeout(() => resolve(pending), 100);
    }),
  ]);

  if (result === pending) {
    fail('Expected promise to settle before the timeout');
  }

  return result as T;
}

describe('StorageClass', () => {
  let storage: TestStorage;
  let mockUIStorage: jasmine.SpyObj<UIStorage>;
  let mockUILog: jasmine.SpyObj<any> & {
    logs: string[];
    errors: string[];
    debugLogs: string[];
  };
  let mockUIAlert: jasmine.SpyObj<any>;

  const entry = (uuid?: string) => ({
    config: uuid ? { uuid } : {},
    name: 'Test entry',
  });

  beforeEach(async () => {
    mockUIStorage = jasmine.createSpyObj<UIStorage>('UIStorage', [
      'get',
      'getOrFail',
      'set',
    ]);
    mockUIStorage.getOrFail.and.resolveTo(null);
    mockUILog = createMockUILog();
    mockUIAlert = createMockUIAlert();
    mockUIAlert.showMessage.and.returnValue(Promise.resolve());

    TestBed.configureTestingModule({
      providers: [
        { provide: UIStorage, useValue: mockUIStorage },
        { provide: UILog, useValue: mockUILog },
      ],
    });

    spyOn(UIAlert, 'getInstance').and.returnValue(mockUIAlert);
    storage = await read(
      TestBed.runInInjectionContext(() => new TestStorage()),
    );
  });

  it('reports successful saves from addAndConfirm, update, and removeByUUID', async () => {
    mockUIStorage.set.and.returnValue(Promise.resolve(true));

    const addResult = await storage.addAndConfirm(entry());
    const uuid = addResult.entry.config.uuid;
    const updateResult = await storage.update({
      ...addResult.entry,
      name: 'Updated entry',
    });
    const removeResult = await storage.removeByUUID(uuid);

    expect(addResult.saved).toBeTrue();
    expect(updateResult).toBeTrue();
    expect(removeResult).toBeTrue();
    expect(mockUIAlert.showMessage).not.toHaveBeenCalled();
  });

  it('reports failed saves when uiStorage.set resolves something other than true', async () => {
    mockUIStorage.set.and.returnValue(Promise.resolve('not-saved' as any));

    const addResult = await storage.addAndConfirm(entry());
    storage.setEntries([entry('update-uuid')]);
    const updateResult = await storage.update(entry('update-uuid'));
    storage.setEntries([entry('delete-uuid')]);
    const removeResult = await storage.removeByUUID('delete-uuid');

    expect(addResult.saved).toBeFalse();
    expect(updateResult).toBeFalse();
    expect(removeResult).toBeFalse();
    expect(mockUIAlert.showMessage).toHaveBeenCalledTimes(3);
    expect(mockUIAlert.showMessage).toHaveBeenCalledWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(mockUILog.errors).toContain(
      'Storage - Update  - Unsucessfully - update-uuid - save failed',
    );
  });

  it('reports failed saves when uiStorage.set rejects', async () => {
    mockUIStorage.set.and.returnValue(Promise.reject(new Error('set failed')));

    const addResult = await storage.addAndConfirm(entry());
    storage.setEntries([entry('update-uuid')]);
    const updateResult = await storage.update(entry('update-uuid'));
    storage.setEntries([entry('delete-uuid')]);
    const removeResult = await storage.removeByUUID('delete-uuid');

    expect(addResult.saved).toBeFalse();
    expect(updateResult).toBeFalse();
    expect(removeResult).toBeFalse();
    expect(mockUIAlert.showMessage).toHaveBeenCalledTimes(3);
    expect(mockUIAlert.showMessage).toHaveBeenCalledWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(mockUILog.errors).toContain(
      'Storage - Update  - Unsucessfully - update-uuid - save failed',
    );
    // The user gets a text to act on, the reason is only logged.
    expect(mockUIAlert.showMessage.calls.allArgs().flat()).not.toContain('{}');
    expect(mockUILog.error).toHaveBeenCalledWith(
      'Storage - Save Set Exception - Unsuccessfully',
      new Error('set failed'),
    );
  });

  it('tells the user what the caller has for a failed save, not the general text', async () => {
    mockUIStorage.set.and.resolveTo(false);
    const failedMessage = 'STILL_OPEN';

    await storage.addAndConfirm(entry(), { failedMessage });
    storage.setEntries([entry('update-uuid')]);
    await storage.update(entry('update-uuid'), { failedMessage });

    expect(mockUIAlert.showMessage.calls.allArgs()).toEqual([
      ['STILL_OPEN', undefined, undefined, true],
      ['STILL_OPEN', undefined, undefined, true],
    ]);
  });

  it('counts the message of a failed save as shown by the collection', async () => {
    mockUIStorage.set.and.resolveTo(false);
    const shown = StorageClass.getMessagesShown();

    await storage.addAndConfirm(entry());

    expect(StorageClass.getMessagesShown()).toBe(shown + 1);
  });

  it('reports failed saves when uiStorage.set throws synchronously', async () => {
    mockUIStorage.set.and.callFake(() => {
      throw new Error('set threw');
    });

    const addResult = await storage.addAndConfirm(entry());
    storage.setEntries([entry('update-uuid')]);
    const updateResult = await storage.update(entry('update-uuid'));
    storage.setEntries([entry('delete-uuid')]);
    const removeResult = await storage.removeByUUID('delete-uuid');

    expect(addResult.saved).toBeFalse();
    expect(updateResult).toBeFalse();
    expect(removeResult).toBeFalse();
    expect(mockUIAlert.showMessage).toHaveBeenCalledTimes(3);
    expect(mockUIAlert.showMessage).toHaveBeenCalledWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(mockUILog.errors).toContain(
      'Storage - Update  - Unsucessfully - update-uuid - save failed',
    );
  });

  it('handles a rejected alert promise while preserving the storage failure result', async () => {
    const alertError = new Error('alert failed');
    mockUIStorage.set.and.returnValue(Promise.resolve(false));
    mockUIAlert.showMessage.and.callFake(() => Promise.reject(alertError));

    const result = await expectSettled(storage.addAndConfirm(entry()));
    await Promise.resolve();

    expect(result.saved).toBeFalse();
    expect(result.entry.config.uuid).toEqual(jasmine.any(String));
    expect(mockUIAlert.showMessage).toHaveBeenCalledWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(mockUILog.error).toHaveBeenCalledWith(
      'Storage - Alert - Unsuccessfully',
      alertError,
    );
  });

  it('does not wait for alert dismissal before settling a storage failure', async () => {
    const pendingAlert = new Promise<void>(() => undefined);
    const catchSpy = spyOn(pendingAlert, 'catch').and.callThrough();
    mockUIStorage.set.and.returnValue(Promise.resolve(false));
    mockUIAlert.showMessage.and.returnValue(pendingAlert);

    const result = await expectSettled(storage.addAndConfirm(entry()));

    expect(result.saved).toBeFalse();
    expect(catchSpy).toHaveBeenCalledWith(jasmine.any(Function));
  });

  it('keeps update not-found failures distinguishable from save failures', async () => {
    mockUIStorage.set.and.returnValue(Promise.resolve(true));
    storage.setEntries([entry('stored-uuid')]);

    const updateResult = await storage.update(entry('missing-uuid'));

    expect(updateResult).toBeFalse();
    expect(mockUIStorage.set).not.toHaveBeenCalled();
    expect(mockUILog.errors).toContain(
      'Storage - Update  - Unsucessfully - missing-uuid - not found',
    );
    expect(mockUILog.errors).not.toContain(
      'Storage - Update  - Unsucessfully - missing-uuid - save failed',
    );
  });

  it('keeps add returning a cloned entry with a uuid when the save fails', async () => {
    mockUIStorage.set.and.returnValue(Promise.resolve(false));
    const newEntry = entry();

    const result = await storage.add(newEntry);

    expect(result).not.toBe(newEntry);
    expect(result.config.uuid).toEqual(jasmine.any(String));
    expect(storage.getAllEntries()).toEqual([]);
    expect(mockUIAlert.showMessage).toHaveBeenCalledWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
  });

  it('resolves addAndConfirm as an unsaved add when preparation throws', async () => {
    mockUIStorage.set.and.returnValue(Promise.resolve(true));
    storage = await read(
      TestBed.runInInjectionContext(() => new ThrowingPreparationStorage()),
    );
    const newEntry = entry();

    const result = await expectSettled(storage.addAndConfirm(newEntry));

    expect(result.saved).toBeFalse();
    expect(result.entry).not.toBe(newEntry);
    expect(result.entry.config.uuid).toEqual(jasmine.any(String));
    expect(mockUIStorage.set).not.toHaveBeenCalled();
    expect(mockUILog.errors).toContain('Storage - Add - Unsuccessfully');
    expect(mockUIAlert.showMessage).toHaveBeenCalledWith(
      'prepare failed',
      'ADD CRITICAL ERROR',
    );
  });

  it('resolves update as an unsaved update when preparation throws', async () => {
    mockUIStorage.set.and.returnValue(Promise.resolve(true));
    storage = await read(
      TestBed.runInInjectionContext(() => new ThrowingPreparationStorage()),
    );

    const result = await expectSettled(storage.update(entry('update-uuid')));

    expect(result).toBeFalse();
    expect(mockUIStorage.set).not.toHaveBeenCalled();
    expect(mockUILog.errors).toContain(
      'Storage - Update  - Unsucessfully - Execption occured',
    );
    expect(mockUIAlert.showMessage).toHaveBeenCalledWith(
      'Storage - Update  - Unsucessfully - Execption occured - prepare failed',
      'CRITICAL ERROR',
    );
  });

  it('resolves removeByUUID as an unsaved delete when stored data has an unexpected shape', async () => {
    mockUIStorage.set.and.returnValue(Promise.resolve(true));
    const malformedEntry = {};
    Object.defineProperty(malformedEntry, 'config', {
      get: () => {
        throw new Error('stored shape failed');
      },
    });
    storage.setEntries([malformedEntry]);

    const result = await expectSettled(storage.removeByUUID('delete-uuid'));

    expect(result).toBeFalse();
    expect(mockUIStorage.set).not.toHaveBeenCalled();
    expect(mockUILog.errors).toContain('Storage - Delete - Unsuccessfully');
    expect(mockUIAlert.showMessage).toHaveBeenCalledWith(
      'stored shape failed',
      'CRITICAL ERROR',
    );
  });
});

describe('typed storage normalization', () => {
  let mockUIStorage: jasmine.SpyObj<UIStorage>;
  let mockUILog: jasmine.SpyObj<any> & {
    logs: string[];
    errors: string[];
    debugLogs: string[];
  };

  beforeEach(() => {
    mockUIStorage = jasmine.createSpyObj<UIStorage>('UIStorage', [
      'get',
      'getOrFail',
      'set',
    ]);
    mockUIStorage.getOrFail.and.resolveTo(null);
    mockUIStorage.set.and.returnValue(Promise.resolve(true));
    mockUILog = createMockUILog();

    TestBed.configureTestingModule({
      providers: [
        { provide: UIStorage, useValue: mockUIStorage },
        { provide: UILog, useValue: mockUILog },
        { provide: TranslateService, useValue: createMockTranslateService() },
      ],
    });
  });

  it('hands out the stored bean entries, not the beans built from them', async () => {
    const stored = { name: 'Stored', config: { uuid: 'a' } };
    mockUIStorage.getOrFail.and.resolveTo([stored]);
    const storage = await read(
      TestBed.runInInjectionContext(() => new UIBeanStorage()),
    );

    expect(storage.getAllEntries()[0]).toBeInstanceOf(Bean);
    expect(storage.getRawEntries()).toEqual([stored]);
    expect(storage.getRawEntries()[0]).not.toBeInstanceOf(Bean);
  });

  it('normalizes bean numeric fields added through add or addAndConfirm', async () => {
    const storage = await read(
      TestBed.runInInjectionContext(() => new UIBeanStorage()),
    );
    const addBean = new Bean();
    addBean.weight = '250' as unknown as number;
    addBean.cost = '12.5' as unknown as number;
    const confirmBean = new Bean();
    confirmBean.weight = '125' as unknown as number;
    confirmBean.cost = '7.75' as unknown as number;

    await storage.add(addBean);
    await storage.addAndConfirm(confirmBean);

    const entries = storage.getAllEntries();
    expect(entries[0].weight).toBe(250);
    expect(entries[0].cost).toBe(12.5);
    expect(entries[1].weight).toBe(125);
    expect(entries[1].cost).toBe(7.75);
  });

  it('normalizes bean numeric fields updated through update', async () => {
    const storage = await read(
      TestBed.runInInjectionContext(() => new UIBeanStorage()),
    );
    const bean = new Bean();

    const addedBean = await storage.add(bean);
    addedBean.weight = '500' as unknown as number;
    addedBean.cost = '21.25' as unknown as number;
    await storage.update(addedBean);

    const [entry] = storage.getAllEntries();
    expect(entry.weight).toBe(500);
    expect(entry.cost).toBe(21.25);
  });

  it('normalizes brew numeric fields added through add or addAndConfirm', async () => {
    const storage = await read(
      TestBed.runInInjectionContext(() => new UIBrewStorage()),
    );
    const addBrew = new Brew();
    addBrew.brew_quantity = '42' as unknown as number;
    addBrew.grind_weight = '18.5' as unknown as number;
    const confirmBrew = new Brew();
    confirmBrew.brew_quantity = '36' as unknown as number;
    confirmBrew.grind_weight = '16.25' as unknown as number;

    await storage.add(addBrew);
    await storage.addAndConfirm(confirmBrew);

    const entries = storage.getAllEntries();
    expect(entries[0].brew_quantity).toBe(42);
    expect(entries[0].grind_weight).toBe(18.5);
    expect(entries[1].brew_quantity).toBe(36);
    expect(entries[1].grind_weight).toBe(16.25);
  });

  it('normalizes brew numeric fields updated through update', async () => {
    const storage = await read(
      TestBed.runInInjectionContext(() => new UIBrewStorage()),
    );
    const brew = new Brew();

    const addedBrew = await storage.add(brew);
    addedBrew.brew_quantity = '45' as unknown as number;
    addedBrew.grind_weight = '19.5' as unknown as number;
    await storage.update(addedBrew);

    const [entry] = storage.getAllEntries();
    expect(entry.brew_quantity).toBe(45);
    expect(entry.grind_weight).toBe(19.5);
  });
});

describe('StorageClass change info', () => {
  const T0 = 1_800_000_000_000;
  let now: number;
  let mockUIStorage: jasmine.SpyObj<UIStorage>;

  const create = <T>(factory: () => T): T =>
    TestBed.runInInjectionContext(factory);

  beforeEach(() => {
    now = T0;
    spyOn(Date, 'now').and.callFake(() => now);
    mockUIStorage = jasmine.createSpyObj<UIStorage>('UIStorage', [
      'get',
      'getOrFail',
      'set',
    ]);
    mockUIStorage.getOrFail.and.resolveTo(null);
    mockUIStorage.set.and.returnValue(Promise.resolve(true));

    TestBed.configureTestingModule({
      providers: [
        { provide: UIStorage, useValue: mockUIStorage },
        { provide: UILog, useValue: createMockUILog() },
        { provide: TranslateService, useValue: createMockTranslateService() },
        {
          provide: DeviceIdentityService,
          useValue: { getDeviceId: () => 'device-a' },
        },
      ],
    });
    spyOn(UIAlert, 'getInstance').and.returnValue(createMockUIAlert());
  });

  it('does not track entries of untracked collections', async () => {
    for (const dbPath of ['TEST_DB', 'SETTINGS', 'VERSION']) {
      const storage = await read(create(() => new NamedTestStorage(dbPath)));
      const added = await storage.add({ config: {}, name: 'entry' });
      await storage.update({ ...added, name: 'changed' });

      const [stored] = storage.getAllEntries();
      expect(Object.keys(stored.config).sort())
        .withContext(dbPath)
        .toEqual(['unix_timestamp', 'uuid']);
    }
  });

  it('sets all change info fields when a bean is added', async () => {
    const storage = await read(create(() => new UIBeanStorage()));

    const added = await storage.add(new Bean());

    const [stored] = storage.getAllEntries();
    expect(stored.config.created_at).toBe(T0);
    expect(stored.config.updated_at).toBe(T0);
    expect(stored.config.rev).toBe(1);
    expect(stored.config.updated_by).toBe('device-a');
    expect(added.config.rev).toBe(1);
    expect(stored.config.unix_timestamp).toBe(Math.floor(T0 / 1000));
  });

  it('adds an entry under a uuid and time fixed beforehand with one save and one event', async () => {
    const storage = await read(create(() => new UIBrewStorage()));
    const events: any[] = [];
    storage.attachOnEvent().subscribe((event) => events.push(event));

    const added = await storage.add(new Brew(), {
      uuid: 'fixed-uuid',
      unix_timestamp: 1_700_000_000,
    });

    const [stored] = storage.getAllEntries();
    expect(mockUIStorage.set.calls.count()).toBe(1);
    expect(events).toEqual([
      { type: 'ADD', uuids: ['fixed-uuid'], uuid: 'fixed-uuid' },
    ]);
    expect(added.config.uuid).toBe('fixed-uuid');
    expect(stored.config.uuid).toBe('fixed-uuid');
    expect(stored.config.unix_timestamp).toBe(1_700_000_000);
    expect(stored.config.created_at).toBe(T0);
    expect(stored.config.rev).toBe(1);
  });

  it('sets uuid and time itself when they are not fixed beforehand', async () => {
    const storage = await read(create(() => new UIBrewStorage()));
    const brew = new Brew();
    brew.config.uuid = 'copied-uuid';
    brew.config.unix_timestamp = 5;

    const added = await storage.add(brew, {});

    expect(added.config.uuid).not.toBe('copied-uuid');
    expect(added.config.uuid).not.toBe('');
    expect(added.config.unix_timestamp).toBe(Math.floor(T0 / 1000));
  });

  it('overwrites change info copied from another entry on add', async () => {
    const storage = await read(create(() => new UIBrewStorage()));
    const copy = new Brew();
    copy.config.rev = 7;
    copy.config.created_at = 5;
    copy.config.updated_by = 'device-b';

    await storage.add(copy);

    const [stored] = storage.getAllEntries();
    expect(stored.config.rev).toBe(1);
    expect(stored.config.created_at).toBe(T0);
    expect(stored.config.updated_by).toBe('device-a');
  });

  it('counts the revision up with every brew update and keeps created_at', async () => {
    const storage = await read(create(() => new UIBrewStorage()));
    const added = await storage.add(new Brew());
    const unixTimestamp = added.config.unix_timestamp;

    now = T0 + 1000;
    await storage.update(storage.getEntryByUUID(added.config.uuid));
    expect(storage.getAllEntries()[0].config.rev).toBe(2);

    now = T0 + 2000;
    await storage.update(storage.getEntryByUUID(added.config.uuid));
    const [stored] = storage.getAllEntries();
    expect(stored.config.rev).toBe(3);
    expect(stored.config.updated_at).toBe(T0 + 2000);
    expect(stored.config.updated_by).toBe('device-a');
    expect(stored.config.created_at).toBe(T0);
    expect(stored.config.unix_timestamp).toBe(unixTimestamp);
  });

  it('counts up from the stored revision when the caller holds an outdated brew', async () => {
    const storage = await read(create(() => new UIBrewStorage()));
    const added = await storage.add(new Brew());
    const outdated = storage.getEntryByUUID(added.config.uuid);
    await storage.update(storage.getEntryByUUID(added.config.uuid));
    await storage.update(storage.getEntryByUUID(added.config.uuid));

    await storage.update(outdated);

    expect(storage.getAllEntries()[0].config.rev).toBe(4);
  });

  it('keeps the change info on updates without touch', async () => {
    const storage = await read(create(() => new UIBeanStorage()));
    const added = await storage.add(new Bean());
    const bean = storage.getEntryByUUID(added.config.uuid);
    bean.name = 'Migrated';

    now = T0 + 5000;
    const saved = await storage.update(bean, { touch: false });

    const [stored] = storage.getAllEntries();
    expect(saved).toBeTrue();
    expect(stored.name).toBe('Migrated');
    expect(stored.config.rev).toBe(1);
    expect(stored.config.updated_at).toBe(T0);
    expect(stored.config.created_at).toBe(T0);
    expect(stored.config.updated_by).toBe('device-a');
  });

  it('does not create change info fields on legacy entries without touch', async () => {
    const storage = await read(create(() => new NamedTestStorage('MILL')));
    storage.setEntries([
      { config: { uuid: 'legacy', unix_timestamp: 1_600_000_000 }, name: 'a' },
    ]);

    await storage.update(
      { config: { uuid: 'legacy', unix_timestamp: 1_600_000_000 }, name: 'b' },
      { touch: false },
    );

    expect(Object.keys(storage.getAllEntries()[0].config).sort()).toEqual([
      'unix_timestamp',
      'uuid',
    ]);
  });

  it('counts the revision up exactly once when the bean shares its config with the stored entry', async () => {
    const storage = await read(create(() => new UIBeanStorage()));
    const added = await storage.add(new Bean());
    const bean = storage.getEntryByUUID(added.config.uuid);
    const raw = (storage as any).storedData[0];
    // Typed beans are built with Object.assign and keep the stored config.
    expect(bean.config).toBe(raw.config);

    await storage.update(bean);

    expect(storage.getAllEntries()[0].config.rev).toBe(2);
  });

  it('keeps the stored entry apart from the object passed to update', async () => {
    const storage = await read(create(() => new UIBeanStorage()));
    const added = await storage.add(new Bean());
    const bean = storage.getEntryByUUID(added.config.uuid);
    await storage.update(bean);

    bean.name = 'Not saved';
    bean.config.rev = 99;

    const raw = (storage as any).storedData[0];
    expect(raw).not.toBe(bean);
    expect(raw.name).not.toBe('Not saved');
    expect(raw.config.rev).toBe(2);
  });

  it('fills in values with one save and keeps the change info', async () => {
    const storage = await read(create(() => new NamedTestStorage('BREWS')));
    storage.setEntries([
      { config: { uuid: 'a', unix_timestamp: 1, rev: 3 } },
      { config: { uuid: 'b', unix_timestamp: 2 } },
    ]);
    const events: string[] = [];
    storage.attachOnEvent().subscribe((event) => events.push(event.type));

    const saved = await storage.backfillWithoutTouch((entries) => {
      for (const entry of entries) {
        entry.filled = true;
      }
      return entries.length;
    });

    expect(saved).toBeTrue();
    expect(mockUIStorage.set.calls.count()).toBe(1);
    expect(events).toEqual(['UPDATE']);
    const [first, second] = storage.getAllEntries();
    expect(first.filled).toBeTrue();
    expect(first.config.rev).toBe(3);
    expect(second.config).toEqual({ uuid: 'b', unix_timestamp: 2 });
  });

  it('names the added or updated entry in its event, but not on other events', async () => {
    const storage = await read(create(() => new NamedTestStorage('BEANS')));
    const events: any[] = [];
    storage.attachOnEvent().subscribe((event) => events.push(event));

    const added = await storage.add({ config: {}, name: 'Bean' });
    await storage.update(added);
    await storage.backfillWithoutTouch(() => 1);
    await storage.removeByUUID(added.config.uuid);

    expect(events).toEqual([
      { type: 'ADD', uuids: [added.config.uuid], uuid: added.config.uuid },
      { type: 'UPDATE', uuids: [added.config.uuid], uuid: added.config.uuid },
      { type: 'UPDATE', uuids: [] },
      { type: 'DELETE', uuids: [] },
    ]);
  });

  it('does not save when the fill changes nothing', async () => {
    const storage = await read(create(() => new NamedTestStorage('BREWS')));
    storage.setEntries([{ config: { uuid: 'a', unix_timestamp: 1 } }]);

    const saved = await storage.backfillWithoutTouch(() => 0);

    expect(saved).toBeTrue();
    expect(mockUIStorage.set.calls.count()).toBe(0);
  });

  it('reports a failed fill or save', async () => {
    const storage = await read(create(() => new NamedTestStorage('BREWS')));
    storage.setEntries([{ config: { uuid: 'a', unix_timestamp: 1 } }]);

    const thrown = await storage.backfillWithoutTouch(() => {
      throw new Error('fill failed');
    });
    mockUIStorage.set.and.returnValue(Promise.resolve(false));
    const unsaved = await storage.backfillWithoutTouch(() => 1);

    expect(thrown).toBeFalse();
    expect(unsaved).toBeFalse();
  });
});

describe('StorageClass deletion journal', () => {
  const T0 = 1_800_000_000_000;
  let database: Map<string, unknown>;
  let failingWrites: Set<string>;
  let fakeUIStorage: {
    get: jasmine.Spy;
    getOrFail: jasmine.Spy;
    set: jasmine.Spy;
  };

  const create = <T>(factory: () => T): T =>
    TestBed.runInInjectionContext(factory);

  const journal = () =>
    (database.get('DELETION_JOURNAL') ?? []) as Array<{
      collection: string;
      uuid: string;
      deleted_at: number;
      device_id: string;
      rev: number;
    }>;

  const rawEntry = (uuid: string, rev?: number) => ({
    config: {
      uuid,
      unix_timestamp: 1_700_000_000,
      ...(rev === undefined ? {} : { rev }),
    },
  });

  beforeEach(() => {
    spyOn(Date, 'now').and.returnValue(T0);
    database = new Map();
    failingWrites = new Set();
    const read = (key: string) =>
      Promise.resolve(
        database.has(key) ? structuredClone(database.get(key)) : null,
      );
    fakeUIStorage = {
      get: jasmine.createSpy('get').and.callFake(read),
      getOrFail: jasmine.createSpy('getOrFail').and.callFake(read),
      set: jasmine
        .createSpy('set')
        .and.callFake((key: string, value: unknown) => {
          if (failingWrites.has(key)) {
            return Promise.resolve(false);
          }
          database.set(key, structuredClone(value));
          return Promise.resolve(true);
        }),
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: UIStorage, useValue: fakeUIStorage },
        {
          provide: UILog,
          useValue: jasmine.createSpyObj('UILog', [
            'log',
            'info',
            'error',
            'debug',
          ]),
        },
        { provide: TranslateService, useValue: createMockTranslateService() },
        {
          provide: DeviceIdentityService,
          useValue: { getDeviceId: () => 'device-a' },
        },
      ],
    });
    spyOn(UIAlert, 'getInstance').and.returnValue(createMockUIAlert());
  });

  it('writes exactly one note when a brew is deleted', async () => {
    const storage = await read(create(() => new UIBrewStorage()));
    const added = await storage.add(new Brew());
    await storage.update(storage.getEntryByUUID(added.config.uuid));
    const removed: string[] = [];
    storage.attachOnRemove().subscribe((_event) => removed.push(_event.id));

    const deleted = await storage.removeByObject(
      storage.getEntryByUUID(added.config.uuid),
    );

    expect(deleted).toBeTrue();
    expect(storage.getAllEntries()).toEqual([]);
    expect(removed).toEqual([added.config.uuid]);
    expect(journal()).toEqual([
      {
        collection: 'BREWS',
        uuid: added.config.uuid,
        deleted_at: T0,
        device_id: 'device-a',
        rev: 2,
      },
    ]);
  });

  it('notes revision 0 for entries without change info', async () => {
    const storage = await read(create(() => new NamedTestStorage('MILL')));
    storage.setEntries([rawEntry('legacy')]);

    await storage.removeByUUID('legacy');

    expect(journal()).toEqual([jasmine.objectContaining({ rev: 0 })]);
  });

  it('writes no note when the collection could not be saved', async () => {
    const storage = await read(create(() => new NamedTestStorage('BREWS')));
    storage.setEntries([rawEntry('brew-1', 3)]);
    failingWrites.add('BREWS');

    const deleted = await storage.removeByUUID('brew-1');

    expect(deleted).toBeFalse();
    expect(database.has('DELETION_JOURNAL')).toBeFalse();
  });

  it('writes no note for collections without change tracking', async () => {
    for (const dbPath of ['SETTINGS', 'VERSION', 'TEST_DB']) {
      const storage = await read(create(() => new NamedTestStorage(dbPath)));
      storage.setEntries([rawEntry('entry-1')]);

      expect(await storage.removeByUUID('entry-1'))
        .withContext(dbPath)
        .toBeTrue();
    }

    expect(database.has('DELETION_JOURNAL')).toBeFalse();
    expect(fakeUIStorage.getOrFail).not.toHaveBeenCalledWith(
      'DELETION_JOURNAL',
    );
  });

  it('writes no note for an unknown uuid', async () => {
    const storage = await read(create(() => new NamedTestStorage('BREWS')));
    storage.setEntries([rawEntry('brew-1')]);

    expect(await storage.removeByUUID('unknown')).toBeFalse();

    expect(storage.getAllEntries().length).toBe(1);
    expect(database.has('DELETION_JOURNAL')).toBeFalse();
  });

  it('writes the note only when the last entry sharing a uuid is deleted', async () => {
    const storage = await read(create(() => new NamedTestStorage('BREWS')));
    storage.setEntries([rawEntry('twin', 1), rawEntry('twin', 1)]);

    await storage.removeByUUID('twin');
    expect(database.has('DELETION_JOURNAL')).toBeFalse();

    await storage.removeByUUID('twin');
    expect(journal().map((_note) => _note.uuid)).toEqual(['twin']);
  });

  it('keeps the result of the deletion when the note cannot be written', async () => {
    const storage = await read(create(() => new NamedTestStorage('BREWS')));
    storage.setEntries([rawEntry('brew-1')]);
    fakeUIStorage.getOrFail.and.rejectWith(new Error('read failed'));

    expect(await storage.removeByUUID('brew-1')).toBeTrue();
    expect(storage.getAllEntries()).toEqual([]);
    expect(database.has('DELETION_JOURNAL')).toBeFalse();
  });

  it('writes one note per entry when a bean is deleted with its 300 brews', async () => {
    database.set('BEANS', [rawEntry('bean-1', 4)]);
    database.set(
      'BREWS',
      Array.from({ length: 300 }, (_, i) => ({
        ...rawEntry(`brew-${i}`, 1),
        bean: 'bean-1',
      })),
    );
    const beans = create(() => new UIBeanStorage());
    const brews = create(() => new UIBrewStorage());
    await beans.initializeStorage();
    await brews.initializeStorage();

    // The same order as the bean information component: brews, then bean.
    for (const brew of brews.getAllEntries().slice()) {
      await brews.removeByObject(brew);
    }
    await beans.removeByObject(beans.getAllEntries()[0]);

    const notes = journal();
    expect(notes.length).toBe(301);
    expect(notes.filter((_note) => _note.collection === 'BREWS').length).toBe(
      300,
    );
    expect(notes[300]).toEqual(
      jasmine.objectContaining({ collection: 'BEANS', uuid: 'bean-1', rev: 4 }),
    );
    expect(new Set(notes.map((_note) => _note.uuid)).size).toBe(301);
  });

  it('forgets notes about entries that exist again when the collection is loaded', async () => {
    database.set('DELETION_JOURNAL', [
      {
        collection: 'BREWS',
        uuid: 'brew-back',
        deleted_at: 1,
        device_id: 'device-a',
        rev: 1,
      },
      {
        collection: 'BREWS',
        uuid: 'brew-gone',
        deleted_at: 1,
        device_id: 'device-a',
        rev: 1,
      },
    ]);
    // For example imported from a backup taken before the deletion.
    database.set('BREWS', [rawEntry('brew-back', 1)]);
    const brews = create(() => new UIBrewStorage());
    const journalService = TestBed.inject(DeletionJournalService);

    await brews.reinitializeStorage();
    // The journal is cleaned up in the background.
    await journalService.forgetExistingEntries('BREWS', new Set());

    expect(journal().map((_note) => _note.uuid)).toEqual(['brew-gone']);
    expect(brews.getAllEntries().length).toBe(1);
  });

  describe('removeManyByUUID', () => {
    interface Stored {
      config: { uuid: string };
    }
    const uuids = (entries: readonly Stored[]): string[] =>
      entries.map((_entry) => _entry.config.uuid);
    const stored = (key: string) => uuids(database.get(key) as Stored[]);
    const writes = (key: string) =>
      fakeUIStorage.set.calls.allArgs().filter(([_key]) => _key === key).length;

    /** A read collection holding `entries` in memory and stored. */
    async function collection(entries: any[], dbPath = 'BREWS') {
      database.set(dbPath, entries);
      const storage = await read(create(() => new NamedTestStorage(dbPath)));
      const events: any[] = [];
      const removed: string[] = [];
      storage.attachOnEvent().subscribe((_event) => events.push(_event));
      storage.attachOnRemove().subscribe((_event) => removed.push(_event.id));
      return { storage, events, removed };
    }

    it('removes 300 entries with one save, one event and one journal write', async () => {
      const doomed = Array.from({ length: 300 }, (_, i) =>
        rawEntry(`brew-${i}`, i % 5),
      );
      const { storage, events, removed } = await collection([
        rawEntry('first'),
        ...doomed.slice(0, 150),
        rawEntry('middle'),
        ...doomed.slice(150),
        rawEntry('last'),
      ]);
      // Asked for in another order than stored.
      const list = uuids(doomed).reverse();
      // Looked up before, so the entries by uuid are already collected.
      expect(storage.getByUUID('brew-7')).toEqual(rawEntry('brew-7', 2));
      expect(storage.getByUUID('middle')).toEqual(rawEntry('middle'));

      expect(await storage.removeManyByUUID(list)).toBeTrue();

      expect(uuids(storage.getAllEntries())).toEqual([
        'first',
        'middle',
        'last',
      ]);
      expect(stored('BREWS')).toEqual(['first', 'middle', 'last']);
      expect(writes('BREWS')).toBe(1);
      expect(events).toEqual([{ type: 'DELETE', uuids: [] }]);
      expect(removed).toEqual(uuids(doomed));
      expect(writes('DELETION_JOURNAL')).toBe(1);
      expect(journal()).toEqual(
        doomed.map((_entry, i) => ({
          collection: 'BREWS',
          uuid: _entry.config.uuid,
          deleted_at: T0,
          device_id: 'device-a',
          rev: i % 5,
        })),
      );
      expect(storage.getByUUID('brew-7')).toBeUndefined();
      expect(storage.getByUUID('middle')).toEqual(rawEntry('middle'));
    });

    it('removes one entry per time a shared uuid is in the list', async () => {
      const twins = () => [
        { ...rawEntry('twin', 1), name: 'first' },
        rawEntry('other'),
        { ...rawEntry('twin', 2), name: 'second' },
      ];
      const once = await collection(twins());

      expect(await once.storage.removeManyByUUID(['twin'])).toBeTrue();

      // As deleting one by one does: the first stored entry goes, and while
      // a copy is left there is no note.
      expect(database.get('BREWS')).toEqual(twins().slice(1));
      expect(once.storage.getAllEntries()).toEqual(twins().slice(1));
      expect(once.removed).toEqual(['twin']);
      expect(database.has('DELETION_JOURNAL')).toBeFalse();

      const twice = await collection(twins());

      expect(await twice.storage.removeManyByUUID(['twin', 'twin'])).toBeTrue();

      expect(stored('BREWS')).toEqual(['other']);
      expect(uuids(twice.storage.getAllEntries())).toEqual(['other']);
      expect(twice.removed).toEqual(['twin', 'twin']);
      expect(twice.events).toEqual([{ type: 'DELETE', uuids: [] }]);
      expect(journal()).toEqual([
        jasmine.objectContaining({ uuid: 'twin', rev: 2 }),
      ]);
    });

    it('changes nothing while the collection was not read', async () => {
      database.set('BREWS', [rawEntry('brew-1')]);
      const storage = create(() => new NamedTestStorage('BREWS'));
      storage.setEntries([rawEntry('brew-1')]);
      const events: any[] = [];
      storage.attachOnEvent().subscribe((_event) => events.push(_event));

      expect(await storage.removeManyByUUID(['brew-1'])).toBeFalse();
      // Also for an empty list, so it tells whether the collection is
      // written at all.
      expect(await storage.removeManyByUUID([])).toBeFalse();

      expect(uuids(storage.getAllEntries())).toEqual(['brew-1']);
      expect(stored('BREWS')).toEqual(['brew-1']);
      expect(fakeUIStorage.set).not.toHaveBeenCalled();
      expect(events).toEqual([]);
    });

    it('does not save when there is nothing to remove', async () => {
      const { storage, events, removed } = await collection([
        rawEntry('brew-1'),
      ]);

      expect(await storage.removeManyByUUID([])).toBeTrue();
      expect(await storage.removeManyByUUID(['unknown', ''])).toBeTrue();

      expect(uuids(storage.getAllEntries())).toEqual(['brew-1']);
      expect(fakeUIStorage.set).not.toHaveBeenCalled();
      expect(events).toEqual([]);
      expect(removed).toEqual([]);
    });

    it('keeps an entry without a uuid when the list holds an empty one', async () => {
      const entries = () => [{ config: { uuid: '' } }, rawEntry('brew-1')];
      const { storage, events, removed } = await collection(entries());

      expect(await storage.removeManyByUUID([''])).toBeTrue();

      expect(storage.getAllEntries()).toEqual(entries());
      expect(database.get('BREWS')).toEqual(entries());
      expect(fakeUIStorage.set).not.toHaveBeenCalled();
      expect(events).toEqual([]);
      expect(removed).toEqual([]);
    });

    it('writes no note for collections without change tracking', async () => {
      const { storage } = await collection([rawEntry('entry-1')], 'TEST_DB');

      expect(await storage.removeManyByUUID(['entry-1'])).toBeTrue();

      expect(database.get('TEST_DB')).toEqual([]);
      expect(fakeUIStorage.getOrFail).not.toHaveBeenCalledWith(
        'DELETION_JOURNAL',
      );
    });

    // The real UIStorage.set never resolves false; it rejects once its
    // database message was closed or could not be shown.
    for (const failure of ['resolves false', 'rejects']) {
      it(`puts the entries back when the save ${failure}`, async () => {
        const entries = () => [
          rawEntry('a', 1),
          rawEntry('b', 2),
          rawEntry('c', 3),
          rawEntry('d', 4),
          rawEntry('e', 5),
        ];
        const { storage, events, removed } = await collection(entries());
        const before = storage.getAllEntries();
        const kept = [...before];
        expect(storage.getByUUID('d')).toBe(kept[3]);
        fakeUIStorage.set.and.callFake(() =>
          failure === 'rejects'
            ? Promise.reject(new Error('write failed'))
            : Promise.resolve(false),
        );

        expect(await storage.removeManyByUUID(['e', 'a', 'd'])).toBeFalse();

        // The same entries at the same places of the same list.
        expect(storage.getAllEntries()).toBe(before);
        expect(before.length).toBe(5);
        expect(before.every((_entry, i) => _entry === kept[i])).toBeTrue();
        expect(storage.getByUUID('d')).toBe(kept[3]);
        expect(database.get('BREWS')).toEqual(entries());
        expect(events).toEqual([{ type: 'UPDATE', uuids: [] }]);
        expect(removed).toEqual([]);
        expect(database.has('DELETION_JOURNAL')).toBeFalse();
      });
    }

    it('finds the first entry of a shared uuid again after a lookup during the failing save', async () => {
      const { storage } = await collection([
        { ...rawEntry('twin'), name: 'first' },
        rawEntry('other'),
        { ...rawEntry('twin'), name: 'second' },
      ]);
      const first = storage.getAllEntries()[0];
      fakeUIStorage.set.and.callFake(async () => {
        // Collects the entries by uuid while the first one is taken out.
        expect(storage.getByUUID('twin').name).toBe('second');
        return false;
      });

      expect(await storage.removeManyByUUID(['twin'])).toBeFalse();

      expect(storage.getByUUID('twin')).toBe(first);
    });

    it('puts nothing back into entries that were read anew during the failing save', async () => {
      const { storage, removed } = await collection([
        rawEntry('a'),
        rawEntry('b'),
      ]);
      fakeUIStorage.set.and.callFake(async () => {
        // For example an import that replaced the stored entries.
        database.set('BREWS', [rawEntry('imported')]);
        await storage.reinitializeStorage();
        return false;
      });

      expect(await storage.removeManyByUUID(['a'])).toBeFalse();

      expect(uuids(storage.getAllEntries())).toEqual(['imported']);
      expect(stored('BREWS')).toEqual(['imported']);
      expect(removed).toEqual([]);
      expect(database.has('DELETION_JOURNAL')).toBeFalse();
    });

    it('stores an entry added during the failing save together with the entries put back', async () => {
      const { storage, removed } = await collection([
        rawEntry('a'),
        rawEntry('b'),
        rawEntry('c'),
      ]);
      let failing = true;
      let added: Promise<unknown>;
      fakeUIStorage.set.and.callFake(async (key: string, value: unknown) => {
        if (key === 'BREWS' && failing) {
          failing = false;
          added = storage.add(rawEntry('ignored'), { uuid: 'added' });
          return false;
        }
        database.set(key, structuredClone(value));
        return true;
      });

      expect(await storage.removeManyByUUID(['a', 'c'])).toBeFalse();
      await added;

      expect(uuids(storage.getAllEntries())).toEqual(['a', 'b', 'c', 'added']);
      expect(removed).toEqual([]);
      expect(database.has('DELETION_JOURNAL')).toBeFalse();
      expect(stored('BREWS')).toEqual(['a', 'b', 'c', 'added']);
    });

    it('known gap: entries read anew during the save are reported as removed although they are back', async () => {
      const { storage, events, removed } = await collection([
        rawEntry('a'),
        rawEntry('b'),
        rawEntry('c'),
      ]);
      let rereading = true;
      fakeUIStorage.set.and.callFake(async (key: string, value: unknown) => {
        if (key === 'BREWS' && rereading) {
          rereading = false;
          // Reads the entries as they were stored before this save.
          await storage.reinitializeStorage();
        }
        database.set(key, structuredClone(value));
        return true;
      });

      // As deleting a single entry does.
      expect(await storage.removeManyByUUID(['a', 'c'])).toBeTrue();

      expect(removed).toEqual(['a', 'c']);
      expect(events).toEqual([
        { type: 'REINITIALIZE', uuids: [] },
        { type: 'DELETE', uuids: [] },
      ]);
      // No note claims that an entry in memory was deleted ...
      expect(uuids(storage.getAllEntries())).toEqual(['a', 'b', 'c']);
      expect(database.has('DELETION_JOURNAL')).toBeFalse();
      // ... but they are stored only with the next save of the collection.
      expect(stored('BREWS')).toEqual(['b']);
      await storage.update(storage.getByUUID('b'));
      expect(stored('BREWS')).toEqual(['a', 'b', 'c']);
    });
  });
});

describe('StorageClass getByUUID', () => {
  let mockUIStorage: jasmine.SpyObj<UIStorage>;
  let storage: TestStorage;

  const raw = (uuid: string, name = uuid) => ({ config: { uuid }, name });

  beforeEach(async () => {
    mockUIStorage = jasmine.createSpyObj<UIStorage>('UIStorage', [
      'get',
      'getOrFail',
      'set',
    ]);
    mockUIStorage.getOrFail.and.resolveTo([raw('a'), raw('b')]);
    mockUIStorage.set.and.returnValue(Promise.resolve(true));

    TestBed.configureTestingModule({
      providers: [
        { provide: UIStorage, useValue: mockUIStorage },
        { provide: UILog, useValue: createMockUILog() },
      ],
    });
    spyOn(UIAlert, 'getInstance').and.returnValue(createMockUIAlert());
    storage = await read(
      TestBed.runInInjectionContext(() => new TestStorage()),
    );
  });

  it('finds the stored entries that were read', () => {
    expect(storage.getByUUID('a')).toBe(storage.getAllEntries()[0]);
    expect(storage.getByUUID('b')).toBe(storage.getAllEntries()[1]);
    expect(storage.getByUUID('unknown')).toBeUndefined();
  });

  it('finds nothing for an empty uuid', () => {
    expect(storage.getByUUID('')).toBeUndefined();
    expect(storage.getByUUID(null)).toBeUndefined();
    expect(storage.getByUUID(undefined)).toBeUndefined();
  });

  it('finds the first of two entries sharing a uuid', () => {
    const first = raw('same', 'first');
    storage.setEntries([first, raw('same', 'second')]);

    expect(storage.getByUUID('same')).toBe(first);
  });

  it('follows adds, updates and deletes', async () => {
    expect(storage.getByUUID('a')).toBeDefined();

    const added = await storage.add(raw('', 'new'));
    expect(storage.getByUUID(added.config.uuid).name).toBe('new');

    await storage.update(raw('a', 'changed'));
    expect(storage.getByUUID('a').name).toBe('changed');

    await storage.removeByUUID('a');
    expect(storage.getByUUID('a')).toBeUndefined();
    expect(storage.getByUUID('b').name).toBe('b');
  });

  it('follows uuids changed by a fill', async () => {
    expect(storage.getByUUID('a')).toBeDefined();

    await storage.backfillWithoutTouch((_entries) => {
      _entries[0].config.uuid = 'renamed';
      return 1;
    });

    expect(storage.getByUUID('a')).toBeUndefined();
    expect(storage.getByUUID('renamed').name).toBe('a');
  });

  it('follows the entries read again', async () => {
    expect(storage.getByUUID('a')).toBeDefined();
    mockUIStorage.getOrFail.and.resolveTo([raw('c')]);

    await storage.reinitializeStorage();

    expect(storage.getByUUID('a')).toBeUndefined();
    expect(storage.getByUUID('c').name).toBe('c');
  });

  it('finds entries changed outside the storage', () => {
    expect(storage.getByUUID('a')).toBeDefined();

    storage.getAllEntries().push(raw('pushed'));
    storage.getAllEntries()[0].config.uuid = 'moved';

    expect(storage.getByUUID('pushed').name).toBe('pushed');
    expect(storage.getByUUID('moved').name).toBe('a');
    expect(storage.getByUUID('a')).toBeUndefined();
  });

  /** Stores 1000 entries and counts how often an entry is read. */
  function storeCountedEntries(): { reads: () => number } {
    const entries = Array.from({ length: 1000 }, (_v, i) => raw('uuid-' + i));
    let reads = 0;
    storage.setEntries(
      new Proxy(entries, {
        get(_target, _property, _receiver) {
          if (typeof _property === 'string' && /^\d+$/.test(_property)) {
            reads++;
          }
          return Reflect.get(_target, _property, _receiver) as unknown;
        },
      }),
    );
    return { reads: () => reads };
  }

  it('does not walk the entries again for every lookup', () => {
    const { reads } = storeCountedEntries();

    for (let i = 0; i < 1000; i++) {
      expect(storage.getByUUID('uuid-' + i).name).toBe('uuid-' + i);
    }

    // One pass to build the index instead of about 500 000 reads.
    expect(reads()).toBeLessThanOrEqual(1000);
  });

  it('does not walk the entries for every lookup of an added entry', async () => {
    const { reads } = storeCountedEntries();
    storage.getByUUID('uuid-0');
    const added = await storage.add(raw('', 'new'));
    const before = reads();

    for (let i = 0; i < 1000; i++) {
      expect(storage.getByUUID(added.config.uuid).name).toBe('new');
    }

    expect(reads() - before).toBeLessThanOrEqual(1001);
  });

  it('does not walk the entries for every lookup of a uuid changed by a fill', async () => {
    const { reads } = storeCountedEntries();
    storage.getByUUID('uuid-0');
    await storage.backfillWithoutTouch((_entries) => {
      _entries[999].config.uuid = 'renamed';
      return 1;
    });
    const before = reads();

    for (let i = 0; i < 1000; i++) {
      expect(storage.getByUUID('renamed').name).toBe('uuid-999');
    }

    expect(reads() - before).toBeLessThanOrEqual(1000);
  });
});

describe('StorageClass while an import reloads the stores', () => {
  let mockUIStorage: jasmine.SpyObj<UIStorage>;
  let hub: StoreHub;
  let storage: TestStorage;
  let other: NamedTestStorage;

  const raw = (uuid: string, name = uuid) => ({ config: { uuid }, name });

  beforeEach(async () => {
    mockUIStorage = jasmine.createSpyObj<UIStorage>('UIStorage', [
      'get',
      'getOrFail',
      'set',
    ]);
    mockUIStorage.getOrFail.and.resolveTo([raw('a', 'before import')]);
    mockUIStorage.set.and.resolveTo(true);

    TestBed.configureTestingModule({
      providers: [
        { provide: UIStorage, useValue: mockUIStorage },
        { provide: UILog, useValue: createMockUILog() },
      ],
    });
    spyOn(UIAlert, 'getInstance').and.returnValue(createMockUIAlert());
    hub = TestBed.inject(StoreHub);
    storage = await read(
      TestBed.runInInjectionContext(() => new TestStorage()),
    );
    other = await read(
      TestBed.runInInjectionContext(() => new NamedTestStorage('OTHER_DB')),
    );
  });

  it('takes the writes of the reload once the collection was read anew, and holds the others until then', async () => {
    const saved: [string, string[]][] = [];
    mockUIStorage.set.and.callFake(async (key, value: { name: string }[]) => {
      saved.push([key, value.map((stored) => stored.name)]);
      return true;
    });
    let endReload!: () => void;
    let heldOther!: Promise<boolean>;
    let heldBefore!: Promise<boolean>;
    let updatedInReload!: Promise<boolean>;
    const reload = hub.reload(async () => {
      // A write from elsewhere, started from the data before the import.
      heldBefore = storage.update(raw('a', 'background'));
      heldOther = other.update(raw('a', 'other'));
      mockUIStorage.getOrFail.and.resolveTo([raw('a', 'imported')]);
      await storage.reinitializeStorage();
      // A data update of the import, as UIUpdate.checkUpdate() runs it.
      updatedInReload = storage.update(raw('a', 'data update'));
      await expectSettled(updatedInReload);
      await new Promise<void>((resolve) => (endReload = resolve));
    });
    await new Promise((resolve) => setTimeout(resolve));

    expect(await updatedInReload).toBeTrue();
    expect(await heldBefore).toBeTrue();
    // The held write ran on the imported entries, before the data update.
    expect(saved).toEqual([
      ['TEST_DB', ['background']],
      ['TEST_DB', ['data update']],
    ]);
    // The other collection still holds the data from before the import.
    const otherDone = jasmine.createSpy('otherDone');
    void heldOther.then(otherDone);
    await new Promise((resolve) => setTimeout(resolve));
    expect(otherDone).not.toHaveBeenCalled();

    endReload();
    await reload;
    expect(await heldOther).toBeTrue();
  });

  it('holds the writes of a collection read anew outside a reload until the next reload ends', async () => {
    await storage.reinitializeStorage();
    let endReload!: () => void;
    const reload = hub.reload(
      () => new Promise<void>((resolve) => (endReload = resolve)),
    );
    const done = jasmine.createSpy('done');
    void storage.update(raw('a', 'background')).then(done);
    await new Promise((resolve) => setTimeout(resolve));
    expect(done).not.toHaveBeenCalled();

    endReload();
    await reload;
    await new Promise((resolve) => setTimeout(resolve));
    expect(done).toHaveBeenCalledWith(true);
  });
});
