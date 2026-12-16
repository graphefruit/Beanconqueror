import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_SORT_AFTER } from '../../../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../../../enums/preparations/preparationSortOrder';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import {
  BrewUsageStore,
  EquipmentUsage,
} from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly, freezeInDev } from '../../../../stores/core/read-only';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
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

describe('PreparationModalSelectComponent', () => {
  const entries = signal<readonly DeepReadonly<IPreparation>[]>([]);
  const byPreparation = signal<ReadonlyMap<string, EquipmentUsage>>(new Map());
  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  let dismiss: jasmine.Spy;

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
      preparation('Aeropress'),
      preparation('Jebena', { finished: true }),
    ]);
    byPreparation.set(new Map());
    settings.set(new Settings());
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [PreparationModalSelectComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: PreparationStore, useValue: { entries } },
        { provide: BrewUsageStore, useValue: { byPreparation } },
        { provide: SettingsStore, useValue: { settings } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(inputs: {
    multiple?: boolean;
    selectedValues?: string[];
    showFinished?: boolean;
  }) {
    const fixture = TestBed.createComponent(PreparationModalSelectComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    return fixture;
  }

  // The visible name; a method with a machine also carries a hidden name.
  const labels = (element: HTMLElement) =>
    [...element.querySelectorAll('.choice-label')].map((label) =>
      (
        label.querySelector('[aria-hidden="true"]:not(ion-icon)') ?? label
      ).textContent?.trim(),
    );

  it('lists the current methods in the order of the method list with their last use, following the stores', async () => {
    byPreparation.set(
      new Map([
        [
          'aeropress',
          {
            lastBrew: { config: { unix_timestamp: 1772280000 } },
          } as unknown as EquipmentUsage,
        ],
      ]),
    );
    const fixture = await render({ selectedValues: ['aeropress'] });
    const element = fixture.nativeElement as HTMLElement;

    // Used last first, as the method list sorts without a sort of its own.
    expect(labels(element)).toEqual(['Aeropress', 'V60']);
    expect(
      [...element.querySelectorAll('ion-radio p')].map((line) =>
        line.textContent?.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual(['Last used: 28.02.2026', 'Last used: -']);
    // Screen readers hear the method and its machine, not the icon.
    expect(
      element
        .querySelector('.choice-label ion-icon')
        ?.getAttribute('aria-hidden'),
    ).toBe('true');
    expect(
      element.querySelector('.choice-label .visually-hidden')?.textContent,
    ).toBe('V60, connected to Xenia');
    expect(element.querySelectorAll('.choice-label ion-icon').length).toBe(1);
    expect(
      [...element.querySelectorAll('ion-thumbnail ion-icon')].map((icon) =>
        icon.getAttribute('name'),
      ),
    ).toEqual([
      'beanconqueror-preparation-custom',
      'beanconqueror-preparation-custom',
    ]);
    expect(fixture.componentInstance.radioSelection()).toBe('aeropress');

    const sorted = new Settings();
    sorted.preparation_sort.OPEN = {
      sort_after: PREPARATION_SORT_AFTER.NAME,
      sort_order: PREPARATION_SORT_ORDER.ASCENDING,
    };
    settings.set(sorted);
    entries.set([
      ...entries(),
      preparation('Chemex', { attachments: ['a.jpg'] }),
    ]);
    await fixture.whenStable();
    expect(labels(element)).toEqual(['Aeropress', 'Chemex', 'V60']);
    expect(element.querySelectorAll('async-image').length).toBe(1);
  });

  it('offers the archive only when asked for and when there are archived methods', async () => {
    const tabs = (element: HTMLElement) =>
      element.querySelectorAll('ion-segment-button').length;

    expect(tabs((await render({})).nativeElement as HTMLElement)).toBe(1);
    const fixture = await render({ showFinished: true });
    const element = fixture.nativeElement as HTMLElement;
    expect(tabs(element)).toBe(2);

    fixture.componentInstance.segment.set('archive' as never);
    await fixture.whenStable();
    expect(labels(element)).toEqual(['Jebena']);

    entries.set([preparation('V60')]);
    await fixture.whenStable();
    expect(tabs(element)).toBe(1);
  });

  it('chooses one method by its uuid and name', async () => {
    const fixture = await render({ selectedValues: ['v60'] });
    fixture.componentInstance.radioSelection.set('aeropress');

    fixture.componentInstance.choose();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { selected_values: ['aeropress'], selected_text: 'Aeropress' },
      undefined,
      PreparationModalSelectComponent.COMPONENT_ID,
    );
  });

  it('stays open when no method or one no longer stored is chosen', async () => {
    const fixture = await render({});
    fixture.componentInstance.choose();
    fixture.componentInstance.radioSelection.set('deleted');
    fixture.componentInstance.choose();

    expect(dismiss).not.toHaveBeenCalled();
  });

  it('chooses several methods by name and drops ones no longer stored', async () => {
    const fixture = await render({
      multiple: true,
      selectedValues: ['jebena', 'deleted'],
    });
    const element = fixture.nativeElement as HTMLElement;
    // By name in the language, as the brew filter sorted them before.
    expect(labels(element)).toEqual(['Aeropress', 'V60']);
    expect(element.querySelectorAll('ion-checkbox').length).toBe(2);
    expect(fixture.componentInstance.multipleSelection()).toEqual({
      jebena: true,
      deleted: true,
    });

    fixture.componentInstance.tick('v60', true);
    fixture.componentInstance.tick('aeropress', true);
    fixture.componentInstance.tick('jebena', false);
    fixture.componentInstance.tick('aeropress', false);
    fixture.componentInstance.tick('aeropress', true);
    fixture.componentInstance.choose();

    expect(dismiss).toHaveBeenCalledOnceWith(
      {
        selected_values: ['aeropress', 'v60'],
        selected_text: 'Aeropress, V60',
      },
      undefined,
      PreparationModalSelectComponent.COMPONENT_ID,
    );
  });

  it('closes as its own dialog without a choice', async () => {
    const fixture = await render({});

    fixture.componentInstance.dismiss();

    expect(dismiss).toHaveBeenCalledOnceWith(
      undefined,
      undefined,
      PreparationModalSelectComponent.COMPONENT_ID,
    );
  });
});
