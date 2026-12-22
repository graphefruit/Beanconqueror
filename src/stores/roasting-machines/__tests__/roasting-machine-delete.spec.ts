import { TestBed } from '@angular/core/testing';

import { StorageClass } from '../../../classes/storageClass';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIExportImportHelper } from '../../../services/uiExportImportHelper';
import { UIRoastingMachineStorage } from '../../../services/uiRoastingMachineStorage';
import { UIToast } from '../../../services/uiToast';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { ChangeBackup } from '../../settings/change-backup';
import { RoastingMachineActionRunner } from '../roasting-machine-action-runner';

interface StoredBean {
  config: { uuid: string; rev: number; updated_by?: string };
  bean_roast_information: { roaster_machine: string; roast_length: number };
}

const bean = (uuid: string, machine: string): StoredBean => ({
  config: { uuid, rev: 2 },
  bean_roast_information: { roaster_machine: machine, roast_length: 600 },
});

const ERROR_MESSAGE = ['ERROR_OCCURED', 'CARE', undefined, true];
const DOOMED = { uuid: 'doomed', name: 'Gene Café CBR-101' };

/**
 * Deleting a roasting machine through its runner into the real storages:
 * the roasted beans keep their roast without the machine, nothing is
 * written before Undo is gone, and a failed save loses nothing.
 */
describe('Deleting a roasting machine', () => {
  let database: MemoryDatabase;
  let beans: UIBeanStorage;
  let machines: UIRoastingMachineStorage;
  let runner: RoastingMachineActionRunner;
  let showMessage: jasmine.Spy;
  let showUndoToast: jasmine.Spy;
  let backupBeforeChange: jasmine.Spy;

  /** 40 beans roasted on the machine among beans of another one or none. */
  const seed = (): StoredBean[] => [
    bean('other', 'kept'),
    ...Array.from({ length: 40 }, (_, i) => bean(`roast-${i}`, 'doomed')),
    bean('bought', ''),
  ];

  const storedBeans = () => database.values.get('BEANS') as StoredBean[];
  const machinesOf = (entries: readonly unknown[]) =>
    (entries as StoredBean[]).map(
      (_bean) => _bean.bean_roast_information.roaster_machine,
    );

  beforeEach(async () => {
    database = new MemoryDatabase();
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    showUndoToast = jasmine.createSpy('showUndoToast').and.resolveTo(false);
    backupBeforeChange = jasmine
      .createSpy('backupBeforeChange')
      .and.resolveTo(true);
    // The collections tell only once per start that they were not read.
    (
      StorageClass as unknown as { refusedWriteReported: boolean }
    ).refusedWriteReported = false;
    const alert = {
      showConfirm: jasmine.createSpy('showConfirm').and.resolveTo('YES'),
      showMessage,
      withLoadingSpinner: <T>(work: () => Promise<T>) => work(),
    };
    const providers = database.providers();
    // The runner and the collections show their messages in the same place.
    (UIAlert.getInstance as jasmine.Spy).and.returnValue(alert);
    TestBed.configureTestingModule({
      providers: [
        ...providers,
        { provide: UIAlert, useValue: alert },
        {
          provide: UIToast,
          useValue: { showUndoToast, announceUndone: () => undefined },
        },
        { provide: ChangeBackup, useValue: { backupBeforeChange } },
        {
          provide: UIExportImportHelper,
          useValue: { restoreAtStartFailed: () => false },
        },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      ],
    });
    database.values.set('BEANS', seed());
    database.values.set('ROASTING_MACHINES', [
      { config: { uuid: 'kept' } },
      { config: { uuid: 'doomed' } },
    ]);
    beans = TestBed.inject(UIBeanStorage);
    machines = TestBed.inject(UIRoastingMachineStorage);
    await beans.initializeStorage();
    await machines.initializeStorage();
    runner = TestBed.inject(RoastingMachineActionRunner);
  });

  it('backs up, then takes the machine out of 40 beans with one save and deletes it', async () => {
    expect(await runner.delete(DOOMED, ' · 40 roasts')).toBe('deleted');

    expect(backupBeforeChange).toHaveBeenCalledTimes(1);
    expect(database.written()).toEqual([
      'PENDING_DELETION',
      'BEANS',
      'ROASTING_MACHINES',
      'DELETION_JOURNAL',
    ]);
    expect(machinesOf(storedBeans())).toEqual([
      'kept',
      ...Array.from({ length: 40 }, () => ''),
      '',
    ]);
    // Nothing else of the roast is touched.
    expect(storedBeans()[1].bean_roast_information.roast_length).toBe(600);
    expect(storedBeans().map((_bean) => _bean.config.rev)).toEqual([
      2,
      ...Array.from({ length: 40 }, () => 3),
      2,
    ]);
    expect(database.uuids('ROASTING_MACHINES')).toEqual(['kept']);
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('writes nothing when "Undo" was chosen', async () => {
    showUndoToast.and.resolveTo(true);

    expect(await runner.delete(DOOMED, ' · 40 roasts')).toBe('undone');

    expect(database.set).not.toHaveBeenCalled();
    expect(machinesOf(storedBeans())).toEqual(machinesOf(seed()));
    expect(database.uuids('ROASTING_MACHINES')).toEqual(['kept', 'doomed']);
  });

  it('writes nothing when the backup failed', async () => {
    backupBeforeChange.and.resolveTo(false);

    expect(await runner.delete(DOOMED, ' · 40 roasts')).toBe('failed');

    expect(database.set).not.toHaveBeenCalled();
    expect(showUndoToast).not.toHaveBeenCalled();
  });

  it('keeps the machine and its beans when the beans cannot be saved', async () => {
    database.failingWrites.add('BEANS');
    const shown = beans.getAllEntries();

    expect(await runner.delete(DOOMED, ' · 40 roasts')).toBe('failed');

    expect(database.written()).toEqual(['PENDING_DELETION', 'BEANS']);
    expect(database.values.has('PENDING_DELETION')).toBeFalse();
    expect(machinesOf(storedBeans())).toEqual(machinesOf(seed()));
    expect(machinesOf(beans.getAllEntries())).toEqual(machinesOf(seed()));
    expect(machinesOf(shown)).toEqual(machinesOf(seed()));
    expect(database.uuids('ROASTING_MACHINES')).toEqual(['kept', 'doomed']);
    expect(runner.hidden().has('doomed')).toBeFalse();
    // The collection has told the user; the runner adds nothing.
    expect(showMessage).toHaveBeenCalledTimes(1);
    expect(showMessage).not.toHaveBeenCalledWith(...ERROR_MESSAGE);
  });
});
