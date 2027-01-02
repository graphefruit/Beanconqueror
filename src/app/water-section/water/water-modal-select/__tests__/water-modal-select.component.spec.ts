import { provideZonelessChangeDetection, signal } from '@angular/core';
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
import { WaterModalSelectComponent } from '../water-modal-select.component';

const PACK = WATER_TYPES.PURE_COFFEE_WATER;

function water(name: string, finished = false): DeepReadonly<IWater> {
  const entry = new Water();
  entry.name = name;
  entry.finished = finished;
  entry.config.uuid = name.toLowerCase();
  return freezeInDev(JSON.parse(JSON.stringify(entry)) as IWater);
}

describe('WaterModalSelectComponent', () => {
  const entries = signal<readonly DeepReadonly<IWater>[]>([]);
  let dismiss: jasmine.Spy;

  beforeEach(() => {
    // Stored in this order, which is not the order by name.
    entries.set([water('Tap'), water('Old', true), water('Bottled')]);
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [WaterModalSelectComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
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

  async function render(inputs: {
    multiple?: boolean;
    selectedValues?: string[];
    showFinished?: boolean;
  }) {
    const fixture = TestBed.createComponent(WaterModalSelectComponent);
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

  it('lists the current waters by name, following the store', async () => {
    const fixture = await render({ selectedValues: ['bottled'] });
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('app-header')?.textContent).toContain(
      'Select water',
    );
    expect(labels(element)).toEqual(['Bottled', 'Tap']);
    expect(element.querySelectorAll('ion-radio').length).toBe(2);
    expect(fixture.componentInstance.radioSelection()).toBe('bottled');

    entries.set([water('Tap'), water('Spring')]);
    await fixture.whenStable();
    expect(labels(element)).toEqual(['Spring', 'Tap']);
  });

  it('shows each water with its photo, else the pack of its profile, else a drop', async () => {
    entries.set([
      { ...water('A'), attachments: ['a.jpg'], type: PACK },
      { ...water('B'), type: PACK },
      water('C'),
    ]);
    const element = (await render({})).nativeElement as HTMLElement;
    const shown = [...element.querySelectorAll('app-thumb')].map((thumb) =>
      thumb.querySelector('async-image')
        ? 'photo'
        : (thumb.querySelector('img')?.getAttribute('src') ??
          thumb.querySelector('ion-icon')?.getAttribute('name')),
    );
    expect(shown).toEqual([
      'photo',
      'assets/img/water-presets/pure-coffee-water.png',
      'beanconqueror-nodo-droplet',
    ]);
  });

  it('offers the archive only when asked for and when there are archived waters', async () => {
    const tabs = (element: HTMLElement) =>
      element.querySelectorAll('ion-segment-button').length;

    expect(tabs((await render({})).nativeElement as HTMLElement)).toBe(1);
    const fixture = await render({ showFinished: true });
    const element = fixture.nativeElement as HTMLElement;
    expect(tabs(element)).toBe(2);

    fixture.componentInstance.segment.set('archive');
    await fixture.whenStable();
    expect(labels(element)).toEqual(['Old']);

    entries.set([water('Tap')]);
    await fixture.whenStable();
    expect(tabs(element)).toBe(1);
  });

  it('chooses one water by its uuid and name', async () => {
    const fixture = await render({ selectedValues: ['tap'] });
    fixture.componentInstance.radioSelection.set('bottled');

    fixture.componentInstance.choose();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { selected_values: ['bottled'], selected_text: 'Bottled' },
      undefined,
      WaterModalSelectComponent.COMPONENT_ID,
    );
  });

  it('stays open when no water or one no longer stored is chosen', async () => {
    const fixture = await render({});
    fixture.componentInstance.choose();
    fixture.componentInstance.radioSelection.set('deleted');
    fixture.componentInstance.choose();

    expect(dismiss).not.toHaveBeenCalled();
  });

  it('chooses several waters by name and drops ones no longer stored', async () => {
    const fixture = await render({
      multiple: true,
      selectedValues: ['old', 'deleted'],
      showFinished: true,
    });
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('app-header')?.textContent).toContain(
      'Select waters',
    );
    expect(element.querySelectorAll('ion-checkbox').length).toBe(2);
    expect(fixture.componentInstance.multipleSelection()).toEqual({
      old: true,
      deleted: true,
    });
    fixture.componentInstance.segment.set('archive');
    await fixture.whenStable();
    expect(labels(element)).toEqual(['Old']);

    fixture.componentInstance.tick('bottled', true);
    fixture.componentInstance.tick('tap', true);
    fixture.componentInstance.tick('old', false);
    fixture.componentInstance.choose();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { selected_values: ['bottled', 'tap'], selected_text: 'Bottled, Tap' },
      undefined,
      WaterModalSelectComponent.COMPONENT_ID,
    );
  });

  it('closes as its own dialog without a choice', async () => {
    const fixture = await render({});

    fixture.componentInstance.dismiss();

    expect(dismiss).toHaveBeenCalledOnceWith(
      undefined,
      undefined,
      WaterModalSelectComponent.COMPONENT_ID,
    );
  });
});
