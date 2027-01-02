import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { IVessel } from '../../../../interfaces/vessel/iVessel';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { VesselStore } from '../../../../stores/vessels/vessel.store';
import { DrawnChooser } from '../../../brew/sheets/__tests__/drawn-chooser';
import { VesselFormComponent } from '../../vessel-form/vessel-form.component';
import { VesselChooserComponent } from '../vessel-chooser.component';

const vessel = (
  uuid: string,
  name: string,
  weight: unknown,
  finished = false,
) =>
  ({
    name,
    weight,
    finished,
    sort_index: 0,
    config: { uuid, unix_timestamp: 0 },
  }) as IVessel;

describe('VesselChooserComponent', () => {
  const vessels = signal<IVessel[]>([]);
  let form: jasmine.Spy<typeof VesselFormComponent.open>;
  let chooser: DrawnChooser;

  beforeEach(() => {
    vessels.set([
      vessel('carafe', 'Carafe', 238),
      vessel('mug', 'Mug', 0),
      vessel('cup', 'Cup', 182.5),
      vessel('jug', 'Old jug', 400, true),
    ]);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: {} },
        { provide: VesselStore, useValue: { entries: vessels } },
        {
          provide: BrewUsageStore,
          useValue: {
            byVessel: signal(new Map()),
            storedBrewsOf: (_key: string, uuid: string) =>
              uuid === 'v60'
                ? [
                    { vessel: 'mug', config: { unix_timestamp: 20 } },
                    { vessel: 'jug', config: { unix_timestamp: 30 } },
                  ]
                : [],
          },
        },
        {
          provide: SettingsStore,
          useValue: {
            settings: signal({
              vessel_list_order: { sort: 'name', reversed: false },
            }),
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    form = spyOn(VesselFormComponent, 'open').and.resolveTo(undefined);
  });
  afterEach(() => chooser.remove());

  const show = async (chosen: string, preparationId = 'v60') => {
    chooser = await DrawnChooser.open(VesselChooserComponent, {
      chosen,
      preparationId,
    });
  };

  it('offers the vessels of the method first, then all others with their weight, and no vessel', async () => {
    await show('mug');

    expect(chooser.texts('app-sheet-head h1')).toEqual(['Select vessel']);
    expect(chooser.texts('ion-content h2')).toEqual([
      'Last used with this preparation',
      'All',
    ]);
    expect(chooser.names).toEqual(['Mug', 'Carafe', 'Cup', 'No vessel']);
    expect(chooser.checked).toEqual(['Mug']);
    expect(chooser.texts('.end')).toEqual(['238 g', '182.5 g']);
    expect(chooser.rows.map((row) => row.ariaLabel)).toEqual([
      'Mug',
      'Carafe, 238 grams',
      'Cup, 182.5 grams',
      null,
    ]);
    expect(
      chooser.row('No vessel').querySelector('.nothing ion-icon'),
    ).not.toBeNull();
  });

  it('says of a vessel without a name that it has none, beside its weight', async () => {
    vessels.set([vessel('old', '182 g', 182), vessel('text', 'Glass', '96')]);
    await show('old');

    expect(chooser.names).toEqual([
      'Vessel without a name',
      'Glass',
      'No vessel',
    ]);
    expect(chooser.texts('.end')).toEqual(['182 g', '96 g']);
    expect(chooser.rows[0].ariaLabel).toContain('182 grams');
  });

  it('can be searched from nine on, and has no vessel on offer whatever is found', async () => {
    vessels.set(
      Array.from({ length: 8 }, (_, at) => vessel(`v${at}`, `Glass ${at}`, 0)),
    );
    await show('');
    expect(chooser.texts('ion-searchbar')).toEqual([]);

    vessels.update((list) => [...list, vessel('mug', 'Mug', 0)]);
    await chooser.drawn();
    await chooser.search('glass 3');
    expect(chooser.names).toEqual(['Glass 3', 'No vessel']);
    await chooser.search(' cup ');
    expect(chooser.names).toEqual(['No vessel']);
    expect(chooser.texts('app-empty-state')).toEqual([
      'No vessel matches “cup”.',
    ]);
  });

  it('closes with the vessel that is tapped, and with nothing for no vessel', async () => {
    await show('mug');
    await chooser.tap('Cup');
    expect(chooser.closed).toEqual({ data: 'cup', role: 'choose' });
    chooser.remove();

    await show('mug');
    await chooser.tap('No vessel');
    expect(chooser.closed).toEqual({ data: '', role: 'choose' });
  });

  it('closes without a choice by its cross', async () => {
    await show('mug');
    chooser.find('app-sheet-head button').click();
    await chooser.drawn();
    expect(chooser.closed).toEqual({ data: undefined, role: 'cancel' });
  });

  it('keeps an archived vessel of the brew before no vessel, and says that it is one', async () => {
    await show('jug');
    expect(chooser.names.slice(-2)).toEqual(['Old jug', 'No vessel']);
    expect(chooser.row('Old jug').textContent).toContain('Archive');
  });

  it('chooses a new vessel once it is saved, and stays open without one', async () => {
    await show('mug');
    await chooser.press('Add vessel');
    expect(form.calls.mostRecent().args[1]).toEqual({});
    expect(chooser.closed).toBeUndefined();
    expect(document.activeElement?.textContent?.trim()).toBe('Add vessel');

    form.and.resolveTo({ uuid: 'carafe', picked: true });
    await chooser.press('Add vessel');
    expect(chooser.closed).toEqual({ data: 'carafe', role: 'choose' });
  });

  it('edits the chosen vessel and keeps it, and has nothing to edit without one', async () => {
    await show('');
    expect(chooser.texts('app-sheet-keys button')).toEqual(['Add vessel']);
    chooser.remove();

    await show('carafe');
    expect(chooser.find('app-sheet-keys button').ariaLabel).toBe('Edit Carafe');
    await chooser.press('Edit');
    expect(form.calls.mostRecent().args[1]).toEqual({ vessel: vessels()[0] });
    expect(chooser.closed).toBeUndefined();

    form.and.resolveTo({ uuid: 'carafe', picked: false });
    await chooser.press('Edit');
    expect(chooser.closed).toEqual({ data: 'carafe', role: 'choose' });
  });
});
