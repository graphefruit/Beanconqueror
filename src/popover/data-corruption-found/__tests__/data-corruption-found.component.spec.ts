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
    translate.setTranslation('en', {
      PRE_IMPORT_BACKUP_HINT: en.PRE_IMPORT_BACKUP_HINT,
    });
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

  it('compares the entries of the device with those of the backup', async () => {
    const fixture = await render();

    const rows = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('tr'),
    ].map((_row) =>
      [..._row.querySelectorAll('td')].map((_cell) => _cell.textContent),
    );
    expect(rows).toEqual([
      ['Beans', '1', '1'],
      ['Brews', '2', '5'],
      ['Preparation', '1', '1'],
      ['Grinder', '1', '1'],
    ]);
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
