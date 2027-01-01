import { ApplicationRef, ElementRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, provideIonicAngular } from '@ionic/angular';

import { FileInfo } from '@capacitor/filesystem';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { PreImportBackupService } from '../../../services/preImportBackup/pre-import-backup.service';
import { ShareService } from '../../../services/shareService/share-service.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import {
  backupListEntry,
  fileSize,
  SettingsChooseAutomaticBackupToImportComponent,
} from '../settings-choose-automatic-backup-to-import.component';

function file(_name: string, _size: number, _mtime: number): FileInfo {
  return {
    name: _name,
    size: _size,
    type: 'file',
    mtime: _mtime,
    uri: `file:///data/${_name}`,
  };
}

describe('Choosing an automatic backup file to import', () => {
  const automatic = [
    file(
      'Beanconqueror_automatic_export_12_11_2026.zip',
      300,
      Date.UTC(2026, 10, 12, 18),
    ),
  ];
  const beforeImport = [
    file(
      'Beanconqueror_pre_import_2026-11-12_10-00-00-000Z.zip',
      500,
      Date.UTC(2026, 10, 12, 10),
    ),
    file(
      'Beanconqueror_pre_import_2026-11-13_10-00-00-000Z.zip',
      100,
      Date.UTC(2026, 10, 13, 10),
    ),
  ];

  const beforeDataUpdate = file(
    'Beanconqueror_pre_migration_UPDATE_16_2026-11-10_10-00-00-000Z.zip',
    700,
    Date.UTC(2026, 10, 10, 10),
  );

  async function listedEntries(
    _internalBackup?: FileInfo,
    _beforeImport: FileInfo[] = beforeImport,
  ) {
    TestBed.configureTestingModule({
      providers: [
        { provide: ModalController, useValue: {} },
        {
          provide: UIFileHelper,
          useValue: {
            listAutomaticBackupFiles: () => Promise.resolve(automatic),
            statInternalFile: (_name: string) =>
              Promise.resolve(
                _name === 'Beanconqueror.zip' ? _internalBackup : undefined,
              ),
          },
        },
        { provide: UISettingsStorage, useValue: { getSettings: () => ({}) } },
        {
          provide: PreImportBackupService,
          useValue: { list: () => Promise.resolve(_beforeImport) },
        },
        { provide: ShareService, useValue: {} },
        { provide: UIAlert, useValue: {} },
        {
          provide: ElementRef,
          useValue: new ElementRef(document.createElement('div')),
        },
      ],
    });
    const component = TestBed.runInInjectionContext(
      () => new SettingsChooseAutomaticBackupToImportComponent(),
    );

    await TestBed.inject(ApplicationRef).whenStable();
    return component.foundBackupFiles();
  }

  async function listedFiles(_internalBackup?: FileInfo): Promise<FileInfo[]> {
    return (await listedEntries(_internalBackup)).map((_entry) => _entry.file);
  }

  it('labels the backups written before an import or the data updates or of a declined restore instead of showing their names', async () => {
    const declined = file(
      'Beanconqueror_declined_backup_2026-11-09_10-00-00-000Z.zip',
      800,
      Date.UTC(2026, 10, 9, 10),
    );
    const entries = await listedEntries(undefined, [
      beforeDataUpdate,
      declined,
      ...beforeImport,
    ]);

    expect(
      entries.map((_entry) => [
        _entry.file.name,
        _entry.titleKey,
        _entry.hintKey,
      ]),
    ).toEqual([
      [beforeImport[1].name, 'START_DATA.BEFORE_IMPORT', undefined],
      [automatic[0].name, undefined, undefined],
      [beforeImport[0].name, 'START_DATA.BEFORE_IMPORT', undefined],
      [beforeDataUpdate.name, 'BACKUP_BEFORE_DATA_UPDATE', undefined],
      // It tells why it was kept.
      [declined.name, 'BACKUP_DECLINED_AT_START', 'START_DATA.DECLINED_HINT'],
    ]);
  });

  it('offers the backups saved before an import too, the newest file first', async () => {
    expect(await listedFiles()).toEqual([
      beforeImport[1],
      automatic[0],
      beforeImport[0],
    ]);
  });

  it('offers the internal backup first, as it normally holds the newest data', async () => {
    // Older than every other file and still first.
    const internalBackup = file(
      'Beanconqueror.zip',
      200,
      Date.UTC(2026, 10, 11, 10),
    );

    expect(await listedFiles(internalBackup)).toEqual([
      internalBackup,
      beforeImport[1],
      automatic[0],
      beforeImport[0],
    ]);
  });

  it('shows a small backup in kB instead of 0 MB', () => {
    expect(fileSize(4410)).toBe('5kB');
    expect(fileSize(24718)).toBe('0.02MB');
    expect(fileSize(1021246)).toBe('0.97MB');
  });

  it('shows the day in the format of the settings and the local time', () => {
    const backup = file(
      'Beanconqueror.zip',
      4410,
      new Date(2026, 10, 27, 15, 23).getTime(),
    );

    expect(backupListEntry(backup, true, 'YYYY-MM-DD')).toEqual({
      file: backup,
      titleKey: undefined,
      hintKey: undefined,
      latest: true,
      size: '5kB',
      date: '2026-11-27 15:23',
    });
  });

  it('marks only the internal backup as the latest one', async () => {
    const internalBackup = file(
      'Beanconqueror.zip',
      200,
      Date.UTC(2026, 10, 11, 10),
    );

    expect(
      (await listedEntries(internalBackup)).map((_entry) => _entry.latest),
    ).toEqual([true, false, false, false]);
  });
});

type StencilElement = HTMLElement & {
  componentOnReady?: () => Promise<unknown>;
};

/** Ionic moves the name of ion-button to the button in its shadow root. */
function nameOf(_button: HTMLElement): string | null {
  return (
    _button.shadowRoot?.querySelector('button')?.getAttribute('aria-label') ??
    _button.getAttribute('aria-label')
  );
}

describe('Sharing a backup file from the list', () => {
  const beforeImport = file(
    'Beanconqueror_pre_import_2026-11-12_10-00-00-000Z.zip',
    500,
    new Date(2026, 10, 12, 11).getTime(),
  );
  const beforeDataUpdate = file(
    'Beanconqueror_pre_migration_UPDATE_16_2026-11-10_10-00-00-000Z.zip',
    700,
    new Date(2026, 10, 10, 11, 5).getTime(),
  );
  const internalBackup = file(
    'Beanconqueror.zip',
    300,
    new Date(2026, 10, 9, 8, 30).getTime(),
  );
  let shareStoredFile: jasmine.Spy;
  let showMessage: jasmine.Spy;

  beforeEach(() => {
    shareStoredFile = jasmine.createSpy('shareStoredFile').and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideIonicAngular(),
        provideTranslateService(),
        { provide: ModalController, useValue: {} },
        {
          provide: UIFileHelper,
          useValue: {
            listAutomaticBackupFiles: () => Promise.resolve([]),
            statInternalFile: () => Promise.resolve(internalBackup),
          },
        },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => ({ date_format: 'DD.MM.YYYY' }) },
        },
        {
          provide: PreImportBackupService,
          useValue: {
            list: () => Promise.resolve([beforeImport, beforeDataUpdate]),
          },
        },
        { provide: ShareService, useValue: { shareStoredFile } },
        { provide: UIAlert, useValue: { showMessage } },
        {
          provide: ElementRef,
          useValue: new ElementRef(document.createElement('div')),
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      BACK: 'Back',
      CHOOSE_BACKUP: 'Choose backup',
      BACKUP_BEFORE_DATA_UPDATE: 'Data before the update to 9.0',
      LATEST_AUTOMATIC_BACKUP: 'Latest automatic backup',
      START_DATA: {
        BEFORE_IMPORT: 'Before the import',
        IMPORT_HINT: 'Replaces the data on this device; it is backed up first.',
      },
      A11Y: {
        SHARE_BACKUP_FILE: 'Share {{name}} from {{date}}',
        SHARE_LATEST_BACKUP_FILE:
          'Share {{name}}, the latest automatic backup, from {{date}}',
      },
    });
    translate.use('en');
  });

  let component: SettingsChooseAutomaticBackupToImportComponent;

  async function render(
    _inputs: { chosen?: string; hintKey?: string } = {},
  ): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(
      SettingsChooseAutomaticBackupToImportComponent,
    );
    for (const [name, value] of Object.entries(_inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    component = fixture.componentInstance;
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('names the share button of each backup by its label, day and time', async () => {
    const element = await render();

    const buttons = [
      ...element.querySelectorAll<StencilElement>('ion-item ion-button'),
    ];
    await Promise.all(buttons.map((_button) => _button.componentOnReady?.()));
    expect(buttons.map(nameOf)).toEqual([
      'Share Beanconqueror.zip, the latest automatic backup, from 09.11.2026 08:30',
      'Share Before the import from 12.11.2026 11:00',
      'Share Data before the update to 9.0 from 10.11.2026 11:05',
    ]);
    const labels = [...element.querySelectorAll('ion-item ion-label')].map(
      (_label) =>
        [..._label.children]
          .map((_line) => _line.textContent?.replace(/\s+/g, ' ').trim())
          .join(' | '),
    );
    expect(labels).toEqual([
      'Beanconqueror.zip | Latest automatic backup · 09.11.2026 08:30 · 1kB',
      'Before the import | 12.11.2026 11:00 · 1kB',
      'Data before the update to 9.0 | 10.11.2026 11:05 · 1kB',
    ]);
  });

  it('waits for the list before it says that there is no backup', async () => {
    let listed: (files: FileInfo[]) => void = () => undefined;
    const files = TestBed.inject(UIFileHelper);
    spyOn(files, 'statInternalFile').and.resolveTo(undefined);
    spyOn(files, 'listAutomaticBackupFiles').and.returnValue(
      new Promise((resolve) => (listed = resolve)),
    );
    spyOn(TestBed.inject(PreImportBackupService), 'list').and.resolveTo([]);
    const fixture = TestBed.createComponent(
      SettingsChooseAutomaticBackupToImportComponent,
    );
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    const status = element.querySelector('[role="status"]');
    expect(status?.textContent?.trim()).toBe('PLEASE_WAIT');
    expect(status?.querySelector('app-busy-mark')).not.toBeNull();
    expect(element.textContent).not.toContain('NO_AUTOMATIC_BACKUPS_FOUND');

    listed([]);
    await fixture.whenStable();
    expect(element.querySelector('[role="status"]')).toBeNull();
    expect(element.textContent).toContain('NO_AUTOMATIC_BACKUPS_FOUND');
  });

  it('shares the file of the backup and says nothing more when it was shared or the dialog closed', async () => {
    const element = await render();

    (element.querySelectorAll('ion-item ion-button')[2] as HTMLElement).click();
    await Promise.resolve();

    expect(shareStoredFile).toHaveBeenCalledOnceWith(beforeDataUpdate.uri);
    expect(showMessage).not.toHaveBeenCalled();
    // Sharing does not choose the backup for the import.
    expect(component.importChoosenURI()).toBe('');
  });

  it('has the backup named when it opens already chosen, none when it is not listed', async () => {
    await render({ chosen: beforeImport.name });
    expect(component.importChoosenURI()).toBe(beforeImport.uri);

    await render({ chosen: 'gone.zip' });
    expect(component.importChoosenURI()).toBe('');
  });

  it('says what the import does to the current data below its button', async () => {
    const element = await render({ hintKey: 'START_DATA.IMPORT_HINT' });

    expect(
      element.querySelector('.answers app-button-hint')?.textContent?.trim(),
    ).toBe('Replaces the data on this device; it is backed up first.');
  });

  it('says nothing more when no hint is given', async () => {
    const element = await render();

    expect(element.querySelector('app-button-hint')).toBeNull();
  });

  it('is titled as the choice of a backup, with a way back and no close button', async () => {
    const element = await render();

    expect(element.querySelector('h1')?.textContent?.trim()).toBe(
      'Choose backup',
    );
    const back = element.querySelector<StencilElement>('ion-header ion-button');
    await back.componentOnReady?.();
    // Ionic moves the name bound by Angular into its shadow root on a render
    // of its own, which may come a few frames after the button is ready.
    for (let frame = 0; frame < 60 && !nameOf(back); frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    expect(nameOf(back)).toBe('Back');
    expect(
      [...element.querySelectorAll('ion-button')].map((_button) =>
        _button.textContent?.trim(),
      ),
    ).not.toContain('Close');
  });

  it('tells the user when the backup could not be shared', async () => {
    shareStoredFile.and.resolveTo(false);
    const component = TestBed.runInInjectionContext(
      () => new SettingsChooseAutomaticBackupToImportComponent(),
    );

    await component.share(beforeImport.uri);

    expect(showMessage).toHaveBeenCalledOnceWith(
      'BACKUP_NOT_SHARED',
      undefined,
      undefined,
      true,
    );
  });
});

describe('Answering the choice of a backup', () => {
  const backup = file(
    'Beanconqueror.zip',
    300,
    new Date(2026, 10, 9, 8, 30).getTime(),
  );
  let dismiss: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideIonicAngular(),
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: UIFileHelper,
          useValue: {
            listAutomaticBackupFiles: () =>
              Promise.reject(new Error('not listed')),
            statInternalFile: () => Promise.resolve(backup),
          },
        },
        { provide: UISettingsStorage, useValue: { getSettings: () => ({}) } },
        {
          provide: PreImportBackupService,
          useValue: { list: () => Promise.resolve([]) },
        },
        { provide: ShareService, useValue: {} },
        { provide: UIAlert, useValue: {} },
      ],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(
      SettingsChooseAutomaticBackupToImportComponent,
    );
    await fixture.whenStable();
    return fixture;
  }

  function importButton(_element: HTMLElement): HTMLIonButtonElement {
    return _element.querySelector<HTMLIonButtonElement>('.answers ion-button');
  }

  it('still offers the other backups when the automatic ones cannot be listed', async () => {
    const element = (await render()).nativeElement as HTMLElement;

    expect(element.querySelector('h2')).toBeNull();
    expect(
      [...element.querySelectorAll('ion-item .name')].map(
        (_label) => _label.textContent,
      ),
    ).toEqual([backup.name]);
    expect(importButton(element).disabled).toBeTrue();
  });

  it('imports only after a backup was chosen, and the chosen one', async () => {
    const fixture = await render();
    const component = fixture.componentInstance;

    component.importChoosenURI.set(backup.uri);
    await fixture.whenStable();
    expect(
      importButton(fixture.nativeElement as HTMLElement).disabled,
    ).toBeFalse();

    await component.finish();
    expect(dismiss).toHaveBeenCalledOnceWith(
      { choosenURI: backup.uri },
      undefined,
      SettingsChooseAutomaticBackupToImportComponent.POPOVER_ID,
    );
  });

  it('chooses none when closed', async () => {
    const component = (await render()).componentInstance;

    component.importChoosenURI.set(backup.uri);
    await component.close();
    expect(dismiss).toHaveBeenCalledOnceWith(
      { choosenURI: '' },
      undefined,
      SettingsChooseAutomaticBackupToImportComponent.POPOVER_ID,
    );
  });
});
