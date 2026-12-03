import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import { DataCorruptionFoundComponent } from '../data-corruption-found.component';

describe('DataCorruptionFoundComponent', () => {
  let dismiss: jasmine.Spy;
  let unsubscribe: jasmine.Spy;
  let backButtonHandler: (() => void) | undefined;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    unsubscribe = jasmine.createSpy('unsubscribe');
    TestBed.configureTestingModule({
      imports: [DataCorruptionFoundComponent, TranslateModule.forRoot()],
      providers: [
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
        en.DATA_CORRUPTION_FOUND.ENTRIES,
        en.DATA_CORRUPTION_FOUND.DEVICE,
        en.DATA_CORRUPTION_FOUND.BACKUP,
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

  itKnownWrong(
    'does not say that the data was found in an automatic backup, as it comes from the backup file',
    'always says it was found inside an automatic backup file',
    async () => {
      const fixture = await render();

      const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
      expect(text).not.toContain('found inside an automatic backup');
    },
  );

  itKnownWrong(
    'shows its heading, explanation and buttons in the language of the app',
    'shows them in English in every language',
    async () => {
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
    },
  );

  itKnownWrong(
    'names the columns of the comparison in a header row, so screen readers read each number with its column',
    'puts the column names straight into the table without a header row',
    async () => {
      const fixture = await render();

      const table = (fixture.nativeElement as HTMLElement).querySelector(
        'table',
      );
      expect(table?.querySelectorAll('thead tr th').length).toBe(3);
      expect(table?.querySelectorAll('tbody tr').length).toBe(4);
    },
  );
});
