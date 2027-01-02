import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import en from '../../../../assets/i18n/en.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_SORT_AFTER } from '../../../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../../../enums/preparations/preparationSortOrder';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import {
  BrewUsageStore,
  EquipmentUsage,
} from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly, freezeInDev } from '../../../../stores/core/read-only';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { DrawnChooser } from '../../../brew/sheets/__tests__/drawn-chooser';
import { PreparationModalSelectComponent } from '../preparation-modal-select.component';

function preparation(
  name: string,
  fields: Partial<IPreparation> = {},
): DeepReadonly<IPreparation> {
  const entry = new Preparation();
  entry.name = name;
  entry.config.uuid = name.toLowerCase();
  Object.assign(entry, fields);
  return freezeInDev(JSON.parse(JSON.stringify(entry)) as IPreparation);
}

const usedAt = (at: number) =>
  ({
    brews: 1,
    lastBrew: { config: { unix_timestamp: at } },
  }) as unknown as EquipmentUsage;

describe('PreparationModalSelectComponent', () => {
  const entries = signal<readonly DeepReadonly<IPreparation>[]>([]);
  const byPreparation = signal<ReadonlyMap<string, EquipmentUsage>>(new Map());
  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  let addPreparation: jasmine.Spy<() => Promise<void>>;
  let chooser: DrawnChooser;

  beforeEach(() => {
    // Stored in this order, which is not the order by name.
    entries.set([
      preparation('V60', {
        connectedPreparationDevice: {
          type: 'XENIA',
          url: 'http://xenia',
          customParams: {},
        } as never,
      }),
      // As an old backup can have it.
      preparation('Aeropress', { connectedPreparationDevice: undefined }),
      preparation('Jebena', { finished: true }),
    ]);
    byPreparation.set(new Map());
    settings.set(new Settings());
    addPreparation = jasmine.createSpy('addPreparation').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: PreparationStore, useValue: { entries } },
        { provide: BrewUsageStore, useValue: { byPreparation } },
        { provide: SettingsStore, useValue: { settings } },
        { provide: UIPreparationHelper, useValue: { addPreparation } },
        {
          provide: UIFileHelper,
          useValue: { getInternalFileSrc: () => Promise.resolve(undefined) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });
  afterEach(() => chooser.remove());

  const open = async (inputs: Record<string, unknown> = {}) => {
    chooser = await DrawnChooser.open(PreparationModalSelectComponent, inputs);
  };

  it('lists the current methods in the order of their list, and follows its sort', async () => {
    byPreparation.set(new Map([['aeropress', usedAt(1772280000)]]));
    await open({ selectedValues: ['aeropress'] });

    expect(chooser.texts('app-sheet-head h1')).toEqual(['Select preparation']);
    // Used last first, as the list sorts without a sort of its own.
    expect(chooser.names).toEqual(['Aeropress', 'V60']);
    expect(chooser.checked).toEqual(['Aeropress']);

    settings.set({
      ...new Settings(),
      preparation_sort: {
        ...new Settings().preparation_sort,
        OPEN: {
          sort_after: PREPARATION_SORT_AFTER.NAME,
          sort_order: PREPARATION_SORT_ORDER.ASCENDING,
        },
      },
    });
    entries.update((all) => [...all, preparation('Chemex')]);
    await chooser.drawn();
    expect(chooser.names).toEqual(['Aeropress', 'Chemex', 'V60']);
  });

  it('says when a method was used last, as the settings write dates, and names its machine', async () => {
    byPreparation.set(new Map([['aeropress', usedAt(1772280000)]]));
    await open();
    expect(chooser.texts('.note')).toEqual([
      'Last used: 28.02.2026',
      'Never used',
      'Connected: Xenia',
    ]);
    expect(chooser.row('V60').ariaLabel).toBe(
      'V60, connected to Xenia, Never used',
    );

    settings.set({ ...new Settings(), date_format: 'YYYY/MM/DD' });
    await chooser.drawn();
    expect(chooser.texts('.note')[0]).toBe('Last used: 2026/02/28');

    byPreparation.set(new Map([['aeropress', usedAt(moment().unix())]]));
    await chooser.drawn();
    expect(chooser.texts('.note')[0]).toBe('Last used: today');
  });

  it('closes with the method that is tapped', async () => {
    await open({ selectedValues: ['v60'] });
    await chooser.tap('Aeropress');
    expect(chooser.closed).toEqual({ data: 'aeropress', role: 'choose' });
  });

  it('has the archive only where asked for, and keeps an archived one that is chosen in sight', async () => {
    await open({ showFinished: true });
    expect(chooser.texts('app-fold-section button')[0]).toContain('Archive');
    chooser.remove();

    await open();
    expect(chooser.names).toEqual(['Aeropress', 'V60']);
    chooser.remove();

    await open({ selectedValues: ['jebena'] });
    expect(chooser.names).toEqual(['Aeropress', 'V60', 'Jebena']);
    expect(chooser.checked).toEqual(['Jebena']);
  });

  it('chooses a method that is added from here, and stays where none was saved', async () => {
    await open({ selectedValues: ['v60'] });
    await chooser.press('Add preparation');
    expect(addPreparation).toHaveBeenCalledTimes(1);
    expect(chooser.closed).toBeUndefined();
    expect(document.activeElement?.textContent?.trim()).toBe('Add preparation');

    addPreparation.and.callFake(() => {
      entries.update((all) => [...all, preparation('Chemex')]);
      return Promise.resolve();
    });
    await chooser.press('Add preparation');
    expect(chooser.closed).toEqual({ data: 'chemex', role: 'choose' });
  });
});
