import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { LIVE_REGION } from '../../../../services/a11y/live-region';
import { ImportOutcome } from '../../../../stores/settings/backup-commands';
import { ImportProgress } from '../../../../stores/settings/folder-import-rules';
import { DataSummary } from '../../../../stores/settings/import-sheet-rules';
import { useRunningClock } from '../../../../test-utils/fake-clock';
import {
  FAILURE_AFTER_FOCUS_MS,
  IMPORT_SHEET_ID,
  ImportRun,
  ImportSheetComponent,
} from '../import-sheet.component';

const DEVICE: DataSummary = {
  counts: { BREWS: 6012, BEANS: 312, PREPARATION: 4, MILL: 2 },
  newest: new Date(2026, 11, 3, 12, 4).getTime(),
};
const FILE: DataSummary = {
  counts: { BREWS: 5980, BEANS: 309, PREPARATION: 4, MILL: 2 },
  newest: new Date(2026, 10, 28, 9, 30).getTime(),
};
const IMPORTED: ImportOutcome = {
  kind: 'imported',
  missingFiles: [],
  finished: true,
  skipped: 0,
};

describe('ImportSheetComponent', () => {
  useRunningClock();

  let fixture: ComponentFixture<ImportSheetComponent>;
  let modal: HTMLElement & { canDismiss?: boolean; backdropDismiss?: boolean };
  let dismiss: jasmine.Spy;
  let heard: string[];
  /** Reports progress and ends the import when the test says so. */
  let report: (progress: ImportProgress['phase']) => void;
  let finish: (outcome: ImportOutcome) => void;
  let run: jasmine.Spy;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function title(): HTMLElement {
    return element().querySelector('h1');
  }

  function button(name: string): HTMLElement {
    const found = [...element().querySelectorAll('ion-button')].find(
      (each) =>
        each.textContent.trim() === name ||
        each.getAttribute('aria-label') === name,
    );
    if (!found) {
      throw new Error(`No button ${name}`);
    }
    return found;
  }

  function steps(): string[] {
    return [...element().querySelectorAll('.steps li')].map((each) =>
      each.textContent.replace(/\s+/g, ' ').trim(),
    );
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function create(inputs: {
    savesBackup?: boolean;
    fromFolder?: boolean;
    file?: DataSummary;
    device?: DataSummary;
  }): Promise<void> {
    fixture = TestBed.createComponent(ImportSheetComponent);
    modal = document.createElement('div');
    modal.classList.add('fake-modal');
    spyOn(fixture.nativeElement as HTMLElement, 'closest').and.returnValue(
      modal,
    );
    fixture.componentRef.setInput('file', inputs.file ?? FILE);
    fixture.componentRef.setInput('device', inputs.device ?? DEVICE);
    fixture.componentRef.setInput('savesBackup', inputs.savesBackup ?? true);
    fixture.componentRef.setInput('fromFolder', inputs.fromFolder ?? false);
    fixture.componentRef.setInput('run', run as ImportRun);
    fixture.componentRef.setInput('dateFormat', 'DD.MM.YYYY');
    await settle();
  }

  beforeEach(() => {
    heard = [];
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    run = jasmine.createSpy('run').and.callFake(
      (onProgress: (progress: ImportProgress) => void) =>
        new Promise<ImportOutcome>((resolve) => {
          report = (phase) =>
            onProgress({ phase, done: 0, total: 0, skipped: 0 });
          finish = resolve;
        }),
    );
    TestBed.configureTestingModule({
      imports: [ImportSheetComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: LIVE_REGION,
          useValue: { announce: (message: string) => heard.push(message) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      DATA_BACKUP: {
        STEP_BACKUP: 'Save current data',
        STEP_REPLACE: 'Replace data',
        STEP_FILES: 'Copy photos',
        IMPORT_STEP_STARTED_A11Y: '{{next}} …',
        IMPORT_STEP_DONE_NEXT_A11Y: '{{done}}: done. {{next}} …',
        IMPORT_STEP_FAILED_A11Y: '{{step}} failed.',
        FILE_LACKS: 'Lacks {{brews}} brews and {{beans}} beans.',
      },
      PRE_IMPORT_BACKUP_FAILED: 'Not enough free storage.',
    });
    translate.use('en');
  });

  it('starts its words and its steps in line with the title, however wide its edge is', async () => {
    await create({});
    document.body.append(element());
    // Without these tokens of the app the paddings do not count at all.
    element().style.cssText =
      '--bq-space-1: 4px; --bq-space-3: 12px; --bq-gutter: 24px';
    const start = (part: Element) =>
      part.getBoundingClientRect().left +
      parseFloat(getComputedStyle(part).paddingLeft);
    const page = element().getBoundingClientRect();
    await (
      element().querySelector('ion-content') as HTMLIonContentElement
    ).getScrollElement();
    expect(start(title()) - page.left).toBe(24);
    expect(start(element().querySelector('p')) - page.left).toBe(24);

    button('DATA_BACKUP.BACKUP_AND_REPLACE').click();
    await settle();

    const row = element().querySelector('.steps li');
    expect(start(row) - page.left).toBe(24);
    expect(row.getBoundingClientRect().left).toBe(page.left);
    expect(row.getBoundingClientRect().right).toBeCloseTo(page.right, 0);
    element().remove();
  });

  it('names today and yesterday in the comparison, with the time', async () => {
    spyOn(Date, 'now').and.returnValue(new Date(2026, 11, 4, 8, 0).getTime());
    await create({});
    expect(
      [...element().querySelectorAll('tbody tr:last-child .date')].map((each) =>
        each.textContent.trim(),
      ),
    ).toEqual(['DATA_BACKUP.YESTERDAY', '12:04', '28.11.2026', '09:30']);
  });

  it('compares the device and the file and warns that the file is older', async () => {
    spyOn(Date, 'now').and.returnValue(new Date(2026, 11, 10, 8, 0).getTime());
    await create({});

    expect(title().textContent).toBe('DATA_BACKUP.REPLACE_TITLE');
    const rows = [...element().querySelectorAll('tbody tr')].map((row) =>
      [...row.children].map((cell) => cell.textContent.trim()),
    );
    expect(rows).toEqual([
      ['NAV_BREWS', '6012', '5980'],
      ['NAV_BEANS', '312', '309'],
      ['NAV_PREPARATION', '4', '4'],
      ['NAV_MILL', '2', '2'],
      ['DATA_BACKUP.LAST_CHANGE', '03.12.2026 12:04', '28.11.2026 09:30'],
    ]);
    // Date and time on lines of their own, to fit a narrow column.
    expect(
      [...element().querySelectorAll('tbody tr:last-child .date')].map((each) =>
        each.textContent.trim(),
      ),
    ).toEqual(['03.12.2026', '12:04', '28.11.2026', '09:30']);
    expect(getComputedStyle(element().querySelector('table')).tableLayout).toBe(
      'fixed',
    );
    expect(element().querySelector('.warning').textContent).toBe(
      'Lacks 32 brews and 3 beans.',
    );
    expect(element().textContent).toContain('PRE_IMPORT_BACKUP_HINT');
    expect(run).not.toHaveBeenCalled();
  });

  it('names only the settings when the device holds no entries to save first', async () => {
    await create({
      device: {
        counts: { BREWS: 0, BEANS: 0, PREPARATION: 0, MILL: 0 },
        newest: undefined,
      },
    });

    expect(element().textContent).toContain(
      'DATA_BACKUP.SETTINGS_BACKED_UP_FIRST',
    );
    expect(element().textContent).not.toContain('PRE_IMPORT_BACKUP_HINT');
  });

  it('says in the browser that no backup is saved, and lists no backup step', async () => {
    await create({ savesBackup: false, file: DEVICE });

    expect(element().querySelector('.warning')).toBeNull();
    expect(element().textContent).toContain('PRE_IMPORT_BACKUP_HINT_BROWSER');
    button('DATA_BACKUP.BACKUP_AND_REPLACE').click();
    await settle();
    expect(steps().length).toBe(2);
    expect(steps()[0]).toContain('Replace data');
  });

  it('closes without importing on Cancel', async () => {
    await create({});

    button('CANCEL').click();

    expect(run).not.toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalledOnceWith(
      { outcome: undefined, restore: false },
      undefined,
      IMPORT_SHEET_ID,
    );
  });

  it('cannot be closed while it replaces, and says each step once', async () => {
    await create({});

    button('DATA_BACKUP.BACKUP_AND_REPLACE').click();
    await settle();

    await new Promise((resolve) => setTimeout(resolve));

    expect(run).toHaveBeenCalledTimes(1);
    expect(title().textContent).toBe('DATA_BACKUP.RUNNING_TITLE');
    // The pressed button is gone; the screen reader starts on the title.
    expect(document.activeElement).toBe(title());
    expect(modal.canDismiss).toBeFalse();
    expect(modal.backdropDismiss).toBeFalse();
    expect(element().querySelector('app-sheet-head .close')).toBeNull();

    report('backup');
    report('backup');
    report('save');
    report('apply');
    await settle();

    expect(heard).toEqual([
      'Save current data …',
      'Save current data: done. Replace data …',
      'Replace data: done. Copy photos …',
    ]);
    expect(steps()).toEqual([
      'Save current data DATA_BACKUP.IMPORT_STEP_STATE_DONE',
      'Replace data DATA_BACKUP.IMPORT_STEP_STATE_DONE',
      'Copy photos DATA_BACKUP.IMPORT_STEP_STATE_RUNNING',
    ]);
  });

  it('shows the success, focuses the title and closes with the outcome', async () => {
    await create({});
    button('DATA_BACKUP.BACKUP_AND_REPLACE').click();
    report('backup');
    finish(IMPORTED);
    await settle();
    await new Promise((resolve) => setTimeout(resolve));

    expect(title().textContent).toBe('DATA_BACKUP.DONE_TITLE');
    expect(document.activeElement).toBe(title());
    expect(modal.canDismiss).toBeTrue();
    expect(element().textContent).toContain('IMPORT_SUCCESSFULLY');
    expect(
      steps().every((step) =>
        step.endsWith('DATA_BACKUP.IMPORT_STEP_STATE_DONE'),
      ),
    ).toBeTrue();

    button('DATA_BACKUP.RESTORE_PREVIOUS').click();
    expect(dismiss).toHaveBeenCalledOnceWith(
      { outcome: IMPORTED, restore: true },
      undefined,
      IMPORT_SHEET_ID,
    );
  });

  it('says that nothing changed when the backup failed, and runs no step after it', async () => {
    await create({});
    button('DATA_BACKUP.BACKUP_AND_REPLACE').click();
    report('backup');
    finish({
      kind: 'failed',
      messageKey: 'PRE_IMPORT_BACKUP_FAILED',
      cause: new Error('disk full'),
    });
    await settle();
    await new Promise((resolve) => setTimeout(resolve));

    expect(title().textContent).toBe('DATA_BACKUP.NOTHING_CHANGED_TITLE');
    expect(document.activeElement).toBe(title());
    expect(steps()).toEqual([
      'Save current data DATA_BACKUP.IMPORT_STEP_STATE_FAILED',
      'Replace data DATA_BACKUP.IMPORT_STEP_STATE_NOT_RUN',
      'Copy photos DATA_BACKUP.IMPORT_STEP_STATE_NOT_RUN',
    ]);
    expect(element().textContent).toContain('Not enough free storage.');
    expect(element().querySelector('.details').textContent).toBe(
      'TECHNICAL_DETAILS Error: disk full',
    );
    // Said with its reason only after the title has the focus, so the
    // focus change does not cut it off.
    expect(heard).not.toContain(
      'Save current data failed. Not enough free storage.',
    );
    await new Promise((resolve) => setTimeout(resolve, FAILURE_AFTER_FOCUS_MS));
    expect(heard).toContain(
      'Save current data failed. Not enough free storage.',
    );
    expect(modal.canDismiss).toBeTrue();

    button('CLOSE').click();
    expect(dismiss.calls.mostRecent().args[0].outcome.kind).toBe('failed');
  });

  it('neither focuses nor speaks once it was closed before its timers ran', async () => {
    await create({});
    const focus = spyOn(title(), 'focus');
    button('DATA_BACKUP.BACKUP_AND_REPLACE').click();
    report('backup');
    finish({
      kind: 'failed',
      messageKey: 'PRE_IMPORT_BACKUP_FAILED',
      cause: new Error('disk full'),
    });
    await settle();
    focus.calls.reset();
    fixture.destroy();
    await new Promise((resolve) => setTimeout(resolve, FAILURE_AFTER_FOCUS_MS));

    expect(focus).not.toHaveBeenCalled();
    expect(heard).not.toContain(
      'Save current data failed. Not enough free storage.',
    );
  });

  it('does not say that nothing changed when the data was stored but not read again', async () => {
    await create({});
    button('DATA_BACKUP.BACKUP_AND_REPLACE').click();
    report('save');
    finish({
      kind: 'failed',
      messageKey: 'IMPORT_STORED_RELOAD_FAILED',
      cause: new Error('no theme'),
    });
    await new Promise((resolve) => setTimeout(resolve));
    await settle();

    expect(title().textContent).toBe('DATA_BACKUP.FAILED_TITLE');
  });

  it('can be closed again when the import rejects, without saying that nothing changed', async () => {
    run.and.rejectWith(new Error('unexpected'));
    await create({});

    button('DATA_BACKUP.BACKUP_AND_REPLACE').click();
    await new Promise((resolve) => setTimeout(resolve));
    await settle();

    expect(title().textContent).toBe('DATA_BACKUP.FAILED_TITLE');
    expect(modal.canDismiss).toBeTrue();
    expect(element().textContent).toContain('IMPORT_UNSUCCESSFULLY');
  });

  it('runs only once when the button is pressed twice', async () => {
    await create({});
    button('DATA_BACKUP.BACKUP_AND_REPLACE').click();
    await (
      fixture.componentInstance as unknown as { replace(): Promise<void> }
    ).replace();

    expect(run).toHaveBeenCalledTimes(1);
  });
});
