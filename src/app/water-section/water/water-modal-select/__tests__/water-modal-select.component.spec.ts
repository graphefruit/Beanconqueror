import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../../assets/i18n/en.json';
import { Water } from '../../../../../classes/water/water';
import { WATER_TYPES } from '../../../../../enums/water/waterTypes';
import { IWater } from '../../../../../interfaces/water/iWater';
import { UIFileHelper } from '../../../../../services/uiFileHelper';
import {
  DeepReadonly,
  freezeInDev,
} from '../../../../../stores/core/read-only';
import { WaterStore } from '../../../../../stores/waters/water.store';
import { DrawnChooser } from '../../../../brew/sheets/__tests__/drawn-chooser';
import { WaterFormComponent } from '../../water-form/water-form.component';
import { WaterModalSelectComponent } from '../water-modal-select.component';

function water(
  name: string,
  fields: Record<string, unknown> = {},
): DeepReadonly<IWater> {
  const entry = { ...new Water(), name, ...fields };
  return freezeInDev({
    ...(JSON.parse(JSON.stringify(entry)) as IWater),
    config: { uuid: name.toLowerCase(), unix_timestamp: 1 },
  });
}

describe('WaterModalSelectComponent', () => {
  const entries = signal<readonly DeepReadonly<IWater>[]>([]);
  let chooser: DrawnChooser;

  beforeEach(() => {
    // Stored in this order, which is not the order by name.
    entries.set([
      water('Tap', {
        general_hardness: 8.5,
        general_hardness_type: 'DH',
        total_alkalinity: 5,
        total_alkalinity_type: 'DH',
      }),
      water('Old', { finished: true }),
      water('Bottled'),
    ]);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: {} },
        {
          provide: UIFileHelper,
          useValue: { getInternalFileSrc: () => Promise.resolve(undefined) },
        },
        { provide: WaterStore, useValue: { entries } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });
  afterEach(() => chooser.remove());

  const open = async (inputs: Record<string, unknown> = {}) => {
    chooser = await DrawnChooser.open(WaterModalSelectComponent, inputs);
  };

  it('lists the current waters by name with their hardness, and follows the store', async () => {
    await open({ selectedValues: ['bottled'] });

    expect(chooser.texts('app-sheet-head h1')).toEqual(['Select water']);
    expect(chooser.names).toEqual(['Bottled', 'Tap']);
    expect(chooser.checked).toEqual(['Bottled']);
    expect(chooser.texts('.note')).toEqual(['GH 8.5 · KH 5 °dH']);
    expect(chooser.row('Tap').ariaLabel).toMatch(
      /^Tap, .*8\.5 .*, .*5 .*German/,
    );

    entries.set([water('Tap'), water('Spring')]);
    await chooser.drawn();
    expect(chooser.names).toEqual(['Spring', 'Tap']);
  });

  it('shows each water with its photo, else the pack of its profile, else a drop', async () => {
    const type = WATER_TYPES.PURE_COFFEE_WATER;
    entries.set([
      water('A', { attachments: ['a.jpg'], type }),
      water('B', { type }),
      water('C'),
    ]);
    await open();

    expect(
      chooser.rows.map((row) =>
        row.querySelector('async-image')
          ? 'photo'
          : (row.querySelector('app-thumb img')?.getAttribute('src') ??
            row.querySelector('app-thumb ion-icon')?.getAttribute('name')),
      ),
    ).toEqual([
      'photo',
      'assets/img/water-presets/pure-coffee-water.png',
      'beanconqueror-nodo-droplet',
    ]);
  });

  it('closes with the water that is tapped, also with the one chosen already', async () => {
    await open({ selectedValues: ['tap'] });
    await chooser.tap('Bottled');
    expect(chooser.closed).toEqual({ data: 'bottled', role: 'choose' });
    chooser.remove();

    await open({ selectedValues: ['tap'] });
    await chooser.tap('Tap');
    expect(chooser.closed).toEqual({ data: 'tap', role: 'choose' });
  });

  it('closes without a choice by its cross', async () => {
    await open({ selectedValues: ['tap'] });
    chooser.find('app-sheet-head button').click();
    await chooser.drawn();
    expect(chooser.closed?.data).toBeUndefined();
  });

  it('has the archive folded, open where the chosen one is in there, and only where asked for', async () => {
    await open({ showFinished: true });
    expect(chooser.texts('app-fold-section button')[0]).toContain('Archive');
    expect(chooser.names).toEqual(['Bottled', 'Tap']);
    chooser.find('app-fold-section button').click();
    await chooser.drawn();
    expect(chooser.names).toEqual(['Bottled', 'Tap', 'Old']);
    chooser.remove();

    await open({ showFinished: true, selectedValues: ['old'] });
    expect(chooser.checked).toEqual(['Old']);
    chooser.remove();

    // Without an archive the one that the brew has stays in sight all the same.
    await open({ selectedValues: ['old'] });
    expect(chooser.names).toEqual(['Bottled', 'Tap', 'Old']);
    expect(chooser.texts('[aria-checked="true"] .note')).toEqual(['Archive']);
    chooser.remove();

    await open();
    expect(chooser.names).toEqual(['Bottled', 'Tap']);
  });

  it('chooses a water that is added from here, and stays where none was saved', async () => {
    const form = spyOn(WaterFormComponent, 'open').and.resolveTo();
    await open({ selectedValues: ['tap'] });

    await chooser.press('Add water');
    expect(chooser.closed).toBeUndefined();
    expect(document.activeElement?.textContent?.trim()).toBe('Add water');

    form.and.callFake(() => {
      entries.update((all) => [...all, water('Spring')]);
      return Promise.resolve();
    });
    await chooser.press('Add water');
    expect(chooser.closed).toEqual({ data: 'spring', role: 'choose' });
  });

  it('offers only to add one where there is none', async () => {
    entries.set([]);
    await open();
    expect(chooser.rows).toEqual([]);
    expect(chooser.texts('app-empty-state')).toEqual([]);
    expect(chooser.texts('app-sheet-keys button')).toEqual(['Add water']);
  });

  it('can be searched from nine on', async () => {
    entries.set(Array.from({ length: 8 }, (_, at) => water(`Spring ${at}`)));
    await open();
    expect(chooser.texts('ion-searchbar')).toEqual([]);

    entries.update((all) => [...all, water('Tap')]);
    await chooser.drawn();
    await chooser.search('ta');
    expect(chooser.names).toEqual(['Tap']);
    expect(chooser.rows[0].tabIndex).toBe(0);
    await chooser.search(' zz ');
    expect(chooser.texts('app-empty-state')).toEqual([
      'No water matches “zz”.',
    ]);
  });
});
