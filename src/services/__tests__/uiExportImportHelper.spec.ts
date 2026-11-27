import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular/standalone';

import { PreImportBackupError } from '../preImportBackup/pre-import-backup';
import { UIAlert } from '../uiAlert';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIExportImportHelper } from '../uiExportImportHelper';
import { UIFileHelper } from '../uiFileHelper';
import { UIHelper } from '../uiHelper';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIStorage } from '../uiStorage';

describe('UIExportImportHelper.importWithBackup', () => {
  let exportData: jasmine.Spy;
  let importData: jasmine.Spy;
  let writeBackup: jasmine.Spy;
  let helper: UIExportImportHelper;

  beforeEach(() => {
    exportData = jasmine
      .createSpy('export')
      .and.resolveTo({ SETTINGS: [{}], BREWS: [{}] });
    importData = jasmine.createSpy('import').and.resolveTo({ BACKUP: false });
    writeBackup = jasmine
      .createSpy('writeInternalFileComplete')
      .and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        UIExportImportHelper,
        {
          provide: UIStorage,
          useValue: { export: exportData, import: importData },
        },
        {
          provide: UIFileHelper,
          useValue: { writeInternalFileComplete: writeBackup },
        },
        { provide: Platform, useValue: { is: () => true } },
        {
          provide: UIHelper,
          useValue: { cloneData: (_value: unknown) => structuredClone(_value) },
        },
        {
          provide: UILog,
          useValue: jasmine.createSpyObj('UILog', ['log', 'error']),
        },
        { provide: UISettingsStorage, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UIBrewStorage, useValue: {} },
        { provide: ModalController, useValue: {} },
      ],
    });
    helper = TestBed.inject(UIExportImportHelper);
  });

  it('writes the current data into pre-import/ before importing', async () => {
    writeBackup.and.callFake(async () => {
      expect(importData).not.toHaveBeenCalled();
    });

    await expectAsync(helper.importWithBackup({ BREWS: [] })).toBeResolvedTo({
      BACKUP: false,
    });

    const [zip, path] = writeBackup.calls.argsFor(0);
    expect(zip).toBeInstanceOf(Blob);
    expect(path).toMatch(
      /^pre-import\/Beanconqueror_pre_import_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}-\d{3}Z\.zip$/,
    );
    expect(importData).toHaveBeenCalledOnceWith({ BREWS: [] });
  });

  it('imports nothing when the backup cannot be written', async () => {
    writeBackup.and.rejectWith(new Error('full'));

    await expectAsync(
      helper.importWithBackup({ BREWS: [] }),
    ).toBeRejectedWithError(PreImportBackupError);
    expect(importData).not.toHaveBeenCalled();
  });

  it('writes no backup when nothing is stored', async () => {
    exportData.and.resolveTo({ VERSION: [{}] });

    await helper.importWithBackup({ BREWS: [] });

    expect(writeBackup).not.toHaveBeenCalled();
    expect(importData).toHaveBeenCalled();
  });
});
