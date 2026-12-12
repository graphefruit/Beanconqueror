import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import en from '../../../../assets/i18n/en.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { PREPARATION_SORT_AFTER } from '../../../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../../../enums/preparations/preparationSortOrder';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { FakeStoreSource } from '../../../../stores/core/__tests__/fake-store-source';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BrewChoosePreparationToBrewComponent } from '../brew-choose-preparation-to-brew.component';

/** A method as the store hands it out: plain data, no `Preparation`. */
function preparation(uuid: string): IPreparation {
  const entry = new Preparation();
  entry.config.uuid = uuid;
  entry.name = uuid.toUpperCase();
  return JSON.parse(JSON.stringify(entry)) as IPreparation;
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
  let methods: IPreparation[];
  let stored: ReturnType<typeof signal<readonly IPreparation[]>>;
  let settings: ReturnType<typeof signal<object>>;

  beforeEach(async () => {
    brews = new FakeStoreSource();
    methods = ['v60', 'espresso', 'broken', 'unused'].map(preparation);
    stored = signal<readonly IPreparation[]>(methods);
    settings = signal<object>({
      date_format: 'DD.MM.YYYY',
      preparation_sort: {
        OPEN: {
          sort_after: PREPARATION_SORT_AFTER.UNKNOWN,
          sort_order: PREPARATION_SORT_ORDER.UNKNOWN,
        },
      },
    });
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
          useValue: { settings },
        },
        { provide: ModalController, useValue: { dismiss } },
        { provide: PreparationStore, useValue: { entries: stored } },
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

    // Now used last, it moves to the top.
    expect(names()[0]).toBe(`UNUSED (Last used: ${day(900)} )`);
  });

  it('hands back the method chosen with the keyboard', () => {
    buttons()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true, preparation: jasmine.any(Preparation) },
      undefined,
      BrewChoosePreparationToBrewComponent.COMPONENT_ID,
    );
    // The brew form gets a method instance of its own with the stored data.
    const chosen = (
      dismiss.calls.mostRecent().args[0] as {
        preparation: Preparation;
      }
    ).preparation;
    expect(JSON.parse(JSON.stringify(chosen))).toEqual(methods[1]);
    expect(chosen).not.toBe(methods[1] as unknown as Preparation);
  });

  it('lists the methods as the method list does: last used first without a stored sort', async () => {
    stored.set([methods[3], methods[1], methods[2], methods[0]]);
    await fixture.whenStable();

    expect(names().map((name) => name.split(' ')[0])).toEqual([
      'V60',
      'ESPRESSO',
      'BROKEN',
      'UNUSED',
    ]);
  });

  it('follows the stored methods: archived ones leave, the list sort applies', async () => {
    const archived = { ...methods[0], finished: true };
    stored.set([archived, ...methods.slice(1)]);
    settings.update((current) => ({
      ...current,
      preparation_sort: {
        OPEN: {
          sort_after: PREPARATION_SORT_AFTER.NAME,
          sort_order: PREPARATION_SORT_ORDER.ASCENDING,
        },
      },
    }));
    await fixture.whenStable();

    expect(names().map((name) => name.split(' ')[0])).toEqual([
      'BROKEN',
      'ESPRESSO',
      'UNUSED',
    ]);
  });

  it('marks a method with a connected machine', async () => {
    stored.set([
      {
        ...methods[0],
        connectedPreparationDevice: {
          ...methods[0].connectedPreparationDevice,
          type: PreparationDeviceType.XENIA,
        },
      },
    ]);
    await fixture.whenStable();

    const icon = buttons()[0].querySelector('ion-icon[name="wifi-outline"]');
    expect(icon?.getAttribute('aria-label')).toBe(
      en.PREPARATION_DEVICE_CONNECTION,
    );
  });

  it('shows no method when none is stored', async () => {
    stored.set([]);
    await fixture.whenStable();

    expect(buttons()).toEqual([]);
  });
});
