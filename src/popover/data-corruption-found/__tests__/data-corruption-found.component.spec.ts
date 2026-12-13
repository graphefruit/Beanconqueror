import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { DataCorruptionFoundComponent } from '../data-corruption-found.component';

describe('DataCorruptionFoundComponent', () => {
  let dismiss: jasmine.Spy;
  let unsubscribe: jasmine.Spy;
  let backButtonHandler: (() => void) | undefined;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    unsubscribe = jasmine.createSpy('unsubscribe');
    TestBed.configureTestingModule({
      imports: [DataCorruptionFoundComponent],
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: Platform,
          useValue: {
            backButton: {
              subscribeWithPriority: (
                _priority: number,
                _handler: () => void,
              ) => {
                backButtonHandler = _handler;
                return { unsubscribe };
              },
            },
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render() {
    const fixture = TestBed.createComponent(DataCorruptionFoundComponent);
    fixture.componentRef.setInput('actualUIStorageDataObj', {
      BEANS: 1,
      BREWS: 2,
      PREPARATION: 1,
      MILL: 1,
    });
    fixture.componentRef.setInput('backupDataObj', {
      BEANS: [{}],
      BREWS: [{}, {}, {}, {}, {}],
      PREPARATION: [{}],
      MILL: [{}],
    });
    await fixture.whenStable();
    return fixture;
  }

  it('says where the current data is saved before the backup is restored', async () => {
    const fixture = await render();

    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).toContain(en.PRE_IMPORT_BACKUP_HINT);
  });

  it('says, translated, that a backup not imported is kept, and claims no automatic backup', async () => {
    const fixture = await render();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain(en.DATA_CORRUPTION_FOUND.KEEP_HINT);
    expect(element.textContent).not.toContain('automatic backup file, the');
    expect(
      [...element.querySelectorAll('ion-button')].map((_button) =>
        _button.textContent.trim(),
      ),
    ).toEqual([
      en.DATA_CORRUPTION_FOUND.DONT_IMPORT,
      en.DATA_CORRUPTION_FOUND.IMPORT,
    ]);
  });

  it('compares the entries of the device with those of the backup, with column and row headers', async () => {
    const fixture = await render();

    const rows = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('tr'),
    ].map((_row) =>
      [..._row.querySelectorAll('th, td')].map((_cell) =>
        _cell.textContent.trim(),
      ),
    );
    expect(rows).toEqual([
      [
        en.DATA_CORRUPTION_FOUND.COLUMN_ENTRIES,
        en.DATA_CORRUPTION_FOUND.COLUMN_DEVICE,
        en.DATA_CORRUPTION_FOUND.COLUMN_BACKUP,
      ],
      [en.NAV_BEANS, '1', '1'],
      [en.NAV_BREWS, '2', '5'],
      [en.NAV_PREPARATION, '1', '1'],
      [en.NAV_MILL, '1', '1'],
    ]);
    expect(
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('th')].map(
        (_cell) => _cell.getAttribute('scope'),
      ),
    ).toEqual(['col', 'col', 'col', 'row', 'row', 'row', 'row']);
  });

  it('answers whether to import, and lets the back button go once closed', async () => {
    const fixture = await render();

    await fixture.componentInstance.import();
    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true, import: true },
      undefined,
      DataCorruptionFoundComponent.POPOVER_ID,
    );
    await fixture.componentInstance.dismiss();
    expect(dismiss).toHaveBeenCalledWith(
      { dismissed: true },
      undefined,
      DataCorruptionFoundComponent.POPOVER_ID,
    );
    expect(unsubscribe).not.toHaveBeenCalled();
    fixture.destroy();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('stays open when the back button is pressed, only its buttons answer the question', async () => {
    await render();

    backButtonHandler?.();

    expect(backButtonHandler).toBeDefined();
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('does not say that the data was found in an automatic backup, as it comes from the backup file', async () => {
    const fixture = await render();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).not.toContain('found inside an automatic backup');
  });

  it('shows its heading, explanation and buttons in the language of the app', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    const fixture = await render();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    for (const english of [
      'Data corruption found',
      'Import backup',
      'Dont import backup',
      'how much data',
    ]) {
      expect(text).withContext(english).not.toContain(english);
    }
  });

  it('names the columns of the comparison in a header row, so screen readers read each number with its column', async () => {
    const fixture = await render();

    const table = (fixture.nativeElement as HTMLElement).querySelector('table');
    expect(table?.querySelectorAll('thead tr th').length).toBe(3);
    expect(table?.querySelectorAll('tbody tr').length).toBe(4);
  });

  it('wraps a long heading instead of cutting it off with an ellipsis', async () => {
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    // Ionic's title sets this in its shadow DOM, which a unit test does not load.
    element.querySelector('ion-title').style.whiteSpace = 'nowrap';

    const heading = element.querySelector<HTMLElement>('[role="heading"]');
    expect(heading.textContent.trim()).toBe(en.DATA_CORRUPTION_FOUND.TITLE);
    expect(getComputedStyle(heading).whiteSpace).toBe('normal');
  });
});
