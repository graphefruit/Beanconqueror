import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { DataCorruptionFoundComponent } from '../data-corruption-found.component';

describe('DataCorruptionFoundComponent', () => {
  let dismiss: jasmine.Spy;
  let unsubscribe: jasmine.Spy;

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
            backButton: { subscribeWithPriority: () => ({ unsubscribe }) },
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
});
