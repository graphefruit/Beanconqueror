import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Mill } from '../../../../classes/mill/mill';
import { Settings } from '../../../../classes/settings/settings';
import { IMill } from '../../../../interfaces/mill/iMill';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import {
  BrewUsageStore,
  EquipmentUsage,
} from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly, freezeInDev } from '../../../../stores/core/read-only';
import { MillStore } from '../../../../stores/mills/mill.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { MillModalSelectComponent } from '../mill-modal-select.component';

function mill(name: string, finished = false): DeepReadonly<IMill> {
  const entry = new Mill();
  entry.name = name;
  entry.finished = finished;
  entry.config.uuid = name.toLowerCase();
  return freezeInDev(JSON.parse(JSON.stringify(entry)) as IMill);
}

describe('MillModalSelectComponent', () => {
  const entries = signal<readonly DeepReadonly<IMill>[]>([]);
  const byMill = signal<ReadonlyMap<string, EquipmentUsage>>(new Map());
  const settings = signal<DeepReadonly<ISettings>>(new Settings());
  let dismiss: jasmine.Spy;

  beforeEach(() => {
    // Stored in this order, which is not the order by name.
    entries.set([mill('Zassenhaus'), mill('Hand'), mill('Old', true)]);
    byMill.set(new Map());
    settings.set(new Settings());
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [MillModalSelectComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: MillStore, useValue: { entries } },
        { provide: BrewUsageStore, useValue: { byMill } },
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
    const fixture = TestBed.createComponent(MillModalSelectComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    return fixture;
  }

  const labels = (element: HTMLElement) =>
    [...element.querySelectorAll('.choice-label')].map((label) =>
      label.textContent?.trim(),
    );

  it('lists the current grinders by name with their last use, following the store', async () => {
    byMill.set(
      new Map([
        [
          'hand',
          {
            lastBrew: {
              config: { unix_timestamp: 1772280000 },
              grind_size: '14',
              mill_speed: 0,
            },
          } as unknown as EquipmentUsage,
        ],
      ]),
    );
    const fixture = await render({ selectedValues: ['hand'] });
    const element = fixture.nativeElement as HTMLElement;

    expect(labels(element)).toEqual(['Hand', 'Zassenhaus']);
    const texts = [...element.querySelectorAll('ion-radio p')].map((line) =>
      line.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(texts).toEqual([
      'Last used: 28.02.2026',
      'Last grind setting: 14',
      'Last used: -',
      'Last grind setting: -',
    ]);
    expect(fixture.componentInstance.radioSelection()).toBe('hand');

    entries.set([mill('Hand'), mill('Comandante')]);
    await fixture.whenStable();
    expect(labels(element)).toEqual(['Comandante', 'Hand']);
  });

  it('offers the archive only when asked for and when there are archived grinders', async () => {
    const tabs = (element: HTMLElement) =>
      element.querySelectorAll('ion-segment-button').length;

    expect(tabs((await render({})).nativeElement as HTMLElement)).toBe(1);
    const fixture = await render({ showFinished: true });
    const element = fixture.nativeElement as HTMLElement;
    expect(tabs(element)).toBe(2);

    fixture.componentInstance.segment.set('archive');
    await fixture.whenStable();
    expect(labels(element)).toEqual(['Old']);

    entries.set([mill('Hand')]);
    await fixture.whenStable();
    expect(tabs(element)).toBe(1);
  });

  it('chooses one grinder by its uuid and name', async () => {
    const fixture = await render({ selectedValues: ['zassenhaus'] });
    fixture.componentInstance.radioSelection.set('hand');

    fixture.componentInstance.choose();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { selected_values: ['hand'], selected_text: 'Hand' },
      undefined,
      MillModalSelectComponent.COMPONENT_ID,
    );
  });

  it('stays open when no grinder or one no longer stored is chosen', async () => {
    const fixture = await render({});
    fixture.componentInstance.choose();
    fixture.componentInstance.radioSelection.set('deleted');
    fixture.componentInstance.choose();

    expect(dismiss).not.toHaveBeenCalled();
  });

  it('chooses several grinders by name and drops ones no longer stored', async () => {
    const fixture = await render({
      multiple: true,
      selectedValues: ['old', 'deleted'],
    });
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('ion-checkbox').length).toBe(2);
    expect(fixture.componentInstance.multipleSelection()).toEqual({
      old: true,
      deleted: true,
    });

    fixture.componentInstance.tick('hand', true);
    fixture.componentInstance.tick('zassenhaus', true);
    fixture.componentInstance.tick('old', false);
    fixture.componentInstance.tick('zassenhaus', false);
    fixture.componentInstance.tick('zassenhaus', true);
    fixture.componentInstance.choose();

    expect(dismiss).toHaveBeenCalledOnceWith(
      {
        selected_values: ['hand', 'zassenhaus'],
        selected_text: 'Hand, Zassenhaus',
      },
      undefined,
      MillModalSelectComponent.COMPONENT_ID,
    );
  });

  it('closes as its own dialog without a choice', async () => {
    const fixture = await render({});

    fixture.componentInstance.dismiss();

    expect(dismiss).toHaveBeenCalledOnceWith(
      undefined,
      undefined,
      MillModalSelectComponent.COMPONENT_ID,
    );
  });
});
