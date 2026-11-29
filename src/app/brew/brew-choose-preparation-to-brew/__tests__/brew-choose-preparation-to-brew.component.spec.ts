import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import en from '../../../../assets/i18n/en.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationSortFilterHelperService } from '../../../../services/preparationSortFilterHelper/preparation-sort-filter-helper.service';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { FakeStoreSource } from '../../../../stores/core/__tests__/fake-store-source';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BrewChoosePreparationToBrewComponent } from '../brew-choose-preparation-to-brew.component';

function preparation(uuid: string): Preparation {
  const entry = new Preparation();
  entry.config.uuid = uuid;
  entry.name = uuid.toUpperCase();
  return entry;
}

function brew(method: string, at: number | null): object {
  return {
    method_of_preparation: method,
    config:
      at === null ? null : { uuid: `${method}-${at}`, unix_timestamp: at },
  };
}

/** A time in seconds as the date format of the test shows it. */
const day = (seconds: number) => moment.unix(seconds).format('DD.MM.YYYY');

describe('BrewChoosePreparationToBrewComponent', () => {
  let brews: FakeStoreSource;
  let fixture: ComponentFixture<BrewChoosePreparationToBrewComponent>;
  let dismiss: jasmine.Spy;
  const methods = ['v60', 'espresso', 'broken', 'unused'].map(preparation);

  beforeEach(async () => {
    brews = new FakeStoreSource();
    dismiss = jasmine.createSpy('dismiss').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [
        BrewChoosePreparationToBrewComponent,
        TranslateModule.forRoot(),
      ],
      providers: [
        { provide: UIBrewStorage, useValue: brews },
        {
          provide: SettingsStore,
          useValue: {
            settings: signal({
              date_format: 'DD.MM.YYYY',
              preparation_sort: { OPEN: {} },
            }),
          },
        },
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: UIPreparationStorage,
          useValue: { getAllEntries: () => methods },
        },
        {
          provide: PreparationSortFilterHelperService,
          useValue: {
            initializePreparationsView: (
              _segment: unknown,
              entries: Preparation[],
            ) => entries,
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    await brews.load([
      brew('v60', 300),
      brew('espresso', 100),
      brew('v60', 500),
      brew('v60', 200),
      brew('broken', null),
    ]);
    fixture = TestBed.createComponent(BrewChoosePreparationToBrewComponent);
    await fixture.whenStable();
  });

  const buttons = () => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
      'ion-item[role="button"]',
    ),
  ];
  const names = () =>
    buttons().map((item) => item.textContent.replace(/\s+/g, ' ').trim());

  it('names each method with when it was used last, also "never"', () => {
    expect(names()).toEqual([
      `V60 (Last used: ${day(500)} )`,
      `ESPRESSO (Last used: ${day(100)} )`,
      // A last brew without its time shows the time -1, as it did.
      `BROKEN (Last used: ${day(-1)} )`,
      'UNUSED (Last used: -never )',
    ]);
  });

  it('follows brews stored after it opened', async () => {
    brews.change([...brews.entries, brew('unused', 900)]);
    await fixture.whenStable();

    expect(names()[3]).toBe(`UNUSED (Last used: ${day(900)} )`);
  });

  it('hands back the method chosen with the keyboard', () => {
    buttons()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true, preparation: methods[1] },
      undefined,
      BrewChoosePreparationToBrewComponent.COMPONENT_ID,
    );
  });
});
