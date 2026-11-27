import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular/standalone';

import { FileInfo } from '@capacitor/filesystem';

import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { SettingsChooseAutomaticBackupToImportComponent } from '../settings-choose-automatic-backup-to-import.component';

function file(_name: string, _size: number): FileInfo {
  return {
    name: _name,
    size: _size,
    uri: `file:///${_name}`,
    type: 'file',
    ctime: 0,
    mtime: 0,
  };
}

describe('SettingsChooseAutomaticBackupToImportComponent', () => {
  let fileHelper: jasmine.SpyObj<UIFileHelper>;

  beforeEach(() => {
    fileHelper = jasmine.createSpyObj('UIFileHelper', [
      'listAutomaticBackupFiles',
      'listPreImportBackupFiles',
    ]);
    TestBed.configureTestingModule({
      providers: [
        { provide: UIFileHelper, useValue: fileHelper },
        { provide: ModalController, useValue: {} },
        { provide: UISettingsStorage, useValue: { getSettings: () => ({}) } },
        { provide: UIHelper, useValue: {} },
      ],
    });
  });

  function create() {
    return TestBed.runInInjectionContext(
      () => new SettingsChooseAutomaticBackupToImportComponent(),
    );
  }

  it('lists the backups before an import and before the data update', async () => {
    const automatic = file('Beanconqueror_automatic_export_07_11_2026.zip', 3);
    const preImport = file(
      'Beanconqueror_pre_import_2026-11-07_09-05-01-042Z.zip',
      2,
    );
    const preMigration = file(
      'Beanconqueror_pre_migration_UPDATE_16_2026-11-07_09-05-01-042Z.zip',
      1,
    );
    fileHelper.listAutomaticBackupFiles.and.resolveTo([automatic]);
    fileHelper.listPreImportBackupFiles.and.resolveTo([
      preImport,
      preMigration,
    ]);
    const component = create();

    await component.ngOnInit();

    expect(component.foundBackupFiles).toEqual([
      automatic,
      preImport,
      preMigration,
    ]);
  });

  it('still lists them when the automatic backups cannot be read', async () => {
    const preImport = file(
      'Beanconqueror_pre_import_2026-11-07_09-05-01-042Z.zip',
      2,
    );
    fileHelper.listAutomaticBackupFiles.and.rejectWith(new Error('denied'));
    fileHelper.listPreImportBackupFiles.and.resolveTo([preImport]);
    const component = create();

    await component.ngOnInit();

    expect(component.foundBackupFiles).toEqual([preImport]);
  });
});
