import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Water } from '../../../../../classes/water/water';
import { WATER_TYPES } from '../../../../../enums/water/waterTypes';
import { WATER_UNIT } from '../../../../../enums/water/waterUnit';
import { IWater } from '../../../../../interfaces/water/iWater';
import { UIAnalytics } from '../../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../../services/uiBrewHelper';
import { UIFileHelper } from '../../../../../services/uiFileHelper';
import { UIImage } from '../../../../../services/uiImage';
import { BrewUsageStore } from '../../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../../stores/core/read-only';
import { expectBreaksOnlyWhereNeeded } from '../../../../../test-utils/expect-breaks-only-where-needed';
import { WaterMenu } from '../../water-menu';
import { WaterDetailComponent } from '../water-detail.component';

function entry(fields: Partial<IWater> = {}): DeepReadonly<IWater> {
  const water = new Water();
  water.name = 'Tap water';
  water.config.uuid = 'w1';
  Object.assign(water, fields);
  return JSON.parse(JSON.stringify(water)) as IWater;
}

describe('WaterDetailComponent', () => {
  let fixture: ComponentFixture<WaterDetailComponent>;
  const usage = signal(new Map<string, object>());
  let viewPhotos: jasmine.Spy;
  let showAssociatedBrews: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let addPhoto: jasmine.Spy;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  async function show(water: DeepReadonly<IWater>, titleId = '') {
    fixture = TestBed.createComponent(WaterDetailComponent);
    fixture.componentRef.setInput('water', water);
    fixture.componentRef.setInput('heading', water.name);
    fixture.componentRef.setInput('titleId', titleId);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    usage.set(new Map());
    viewPhotos = jasmine.createSpy('viewPhotos').and.resolveTo();
    showAssociatedBrews = jasmine
      .createSpy('showAssociatedBrews')
      .and.resolveTo();
    trackEvent = jasmine.createSpy('trackEvent');
    addPhoto = jasmine.createSpy('addPhoto').and.resolveTo(false);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: BrewUsageStore, useValue: { byWater: usage } },
        { provide: UIImage, useValue: { viewPhotos } },
        { provide: UIBrewHelper, useValue: { showAssociatedBrews } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: WaterMenu, useValue: { addPhoto } },
        {
          provide: UIFileHelper,
          useValue: { getInternalFileSrc: () => Promise.resolve(undefined) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      WATER_UNIT_PPM_SHORT: 'ppm',
      WATER_UNIT_SAY_MG_L: 'milligrams per litre',
      WATER_UNIT_SAY_DH: 'degrees of German hardness',
      WATER_UNIT_SAY_PPM: 'ppm as calcium carbonate',
      WATER_UNIT_SAY_TDS: 'parts per million',
      WATER_MINERALS: 'Minerals',
      WATER_MINERALS_IN: 'Minerals in {{unit}}',
      WATER_KH_ABOVE_SCA_IN: 'KH above the SCA recommendation ({{range}})',
      WATER_KH_BELOW_SCA_IN: 'KH below the SCA recommendation ({{range}})',
      MILL_STATS_SAY_RANGE: '{{min}} to {{max}}',
      WATER_NO_VALUE: 'no value',
      WATER_BREWS_WITH: 'Brews with this water',
      WATER_TYPE_PURE_COFFEE_WATER: 'Pure Coffee Water',
      WATER_DETAIL_PHOTO_SAY: 'Photo 1 of {{count}} of the water {{name}}',
      WATER_SECTION: {
        WATER: {
          CALCIUM: 'Calcium',
          SODIUM: 'Sodium',
          WATER_UNIT: { MG_L: 'mg/L', DH: '°dH' },
        },
      },
      PREPARATION_LIST_BREWS_OTHER: '{{count}} brews',
      PREPARATION_LIST_TODAY: 'today',
      PREPARATION_LIST_DATE: 'MMM D',
      PREPARATION_LIST_DATE_YEAR: 'MMM D, YYYY',
      MILL_CARD_SAY_LAST: 'last used {{date}}',
      EDIT: 'Edit',
      ADD_PHOTO: 'Add Photo',
    });
    translate.use('en');
  });

  it('shows hardness, alkalinity and dissolved solids, a dash for what is not known', async () => {
    await show(
      entry({
        general_hardness: 8.5,
        general_hardness_type: 'DH' as WATER_UNIT,
        tds: 150,
      }),
    );

    const values = [
      ...element().querySelectorAll('app-value-row .value [aria-hidden]'),
    ].map((value) => value.textContent);
    expect(values).toEqual(['8.5 °dH', '–', '150 ppm']);
    // Said with the units in words, "no value" for the dash.
    const said = [
      ...element().querySelectorAll('app-value-row .value .visually-hidden'),
    ].map((value) => value.textContent);
    expect(said).toEqual([
      '8.5 degrees of German hardness',
      'no value',
      '150 parts per million',
    ]);
    expect(element().querySelector('h1')).toBeNull();
    expect(element().querySelector('h2.title')?.textContent?.trim()).toBe(
      'Tap water',
    );
    // A custom water names no profile.
    expect(element().querySelector('.meta')).toBeNull();
  });

  it('names the profile a water was made from', async () => {
    await show(entry({ type: WATER_TYPES.PURE_COFFEE_WATER }));
    expect(element().querySelector('.meta')?.textContent).toBe(
      'Pure Coffee Water',
    );
  });

  it('tells where the alkalinity stands against the SCA recommendation, only outside it', async () => {
    await show(
      entry({
        total_alkalinity: 125,
        total_alkalinity_type: 'PPM' as WATER_UNIT,
      }),
    );
    expect(element().querySelector('.hint span')?.textContent).toBe(
      'KH above the SCA recommendation (40–75\u00a0ppm)',
    );
    const range = element().querySelector<HTMLElement>('.hint .range');
    expect(range?.textContent).toBe('(40–75\u00a0ppm)');
    expectBreaksOnlyWhereNeeded(range);

    // In the unit of the water, and said in words.
    await show(
      entry({
        total_alkalinity: 2,
        total_alkalinity_type: 'DH' as WATER_UNIT,
      }),
    );
    expect(element().querySelector('.hint span')?.textContent).toBe(
      'KH below the SCA recommendation (2.2–4.2\u00a0°dH)',
    );
    expect(element().querySelector('.hint .visually-hidden')?.textContent).toBe(
      'KH below the SCA recommendation (2.2 to 4.2 degrees of German hardness)',
    );

    await show(
      entry({
        total_alkalinity: 60,
        total_alkalinity_type: 'PPM' as WATER_UNIT,
      }),
    );
    expect(element().querySelector('.hint')).toBeNull();
  });

  it('lists every mineral as a value, the unit they share once in the heading', async () => {
    const minerals = {
      calcium_type: 'MG_L' as WATER_UNIT,
      magnesium_type: 'MG_L' as WATER_UNIT,
      sodium_type: 'MG_L' as WATER_UNIT,
      potassium_type: 'MG_L' as WATER_UNIT,
      chloride_type: 'MG_L' as WATER_UNIT,
      sulfate_type: 'MG_L' as WATER_UNIT,
    };
    await show(entry({ calcium: 40, ...minerals }));

    const rows = element().querySelectorAll<HTMLElement>(
      'ion-item[data-field]',
    );
    expect([...rows].map((row) => row.getAttribute('data-field'))).toEqual([
      'calcium',
      'magnesium',
      'sodium',
      'potassium',
      'chloride',
      'sulfate',
    ]);
    expect(rows[0].querySelector('.visually-hidden')?.textContent).toBe(
      'Calcium, 40 milligrams per litre',
    );
    expect(rows[0].querySelector('.field-value')?.textContent).toBe('40');
    // A value 600 as in the opened card.
    expect(
      getComputedStyle(rows[0].querySelector('.field-value')).fontWeight,
    ).toBe('600');
    expect(rows[2].querySelector('.visually-hidden')?.textContent).toBe(
      'Sodium, no value',
    );
    expect(rows[2].querySelector('.field-value')?.textContent).toBe('–');
    // Values, not buttons: changed through Edit.
    expect(rows[0].hasAttribute('button')).toBeFalse();
    const title = element().querySelectorAll('app-section-title')[0];
    expect(title.querySelector('[aria-hidden]')?.textContent).toBe(
      'Minerals · mg/L',
    );
    expect(title.querySelector('.visually-hidden')?.textContent).toBe(
      'Minerals in milligrams per litre',
    );

    // Different units: each value names its own.
    await show(
      entry({ calcium: 40, ...minerals, sodium_type: 'DH' as WATER_UNIT }),
    );
    expect(
      element().querySelector('ion-item[data-field="calcium"] .field-value')
        ?.textContent,
    ).toBe('40 mg/L');
  });

  it('leads to the brews with the water, where it has some', async () => {
    await show(entry());
    expect(element().textContent).not.toContain('Brews with this water');

    usage.set(
      new Map([
        [
          'w1',
          {
            brews: 13,
            lastBrew: {
              config: { unix_timestamp: Math.floor(Date.now() / 1000) },
            },
          },
        ],
      ]),
    );
    fixture.detectChanges();
    const row = [...element().querySelectorAll<HTMLElement>('ion-item')].find(
      (item) => item.textContent.includes('Brews with this water'),
    );
    expect(row.querySelector('.field-value')?.textContent).toBe(
      '13 · last used today',
    );
    expect(row.querySelector('.visually-hidden')?.textContent).toBe(
      'Brews with this water, 13 brews, last used today',
    );

    row.click();
    expect(showAssociatedBrews).toHaveBeenCalledOnceWith('w1', 'water');
  });

  it('shows the first photo, which opens all of them, and the note', async () => {
    await show(entry({ attachments: ['a.jpg', 'b.jpg'], note: 'Filtered' }));

    const photo = element().querySelector<HTMLButtonElement>('button.photo');
    expect(photo.getAttribute('aria-label')).toBe(
      'Photo 1 of 2 of the water Tap water',
    );
    expect(photo.querySelector('.count')?.textContent).toBe('1 / 2');
    photo.click();
    await fixture.whenStable();
    expect(viewPhotos).toHaveBeenCalledTimes(1);
    expect(trackEvent).toHaveBeenCalledWith('WATER', 'PHOTO_VIEW');
    expect(element().querySelector('.note')?.textContent).toBe('Filtered');
  });

  it('adds a photo without the form where it has none, and then moves the focus to it', async () => {
    const water = entry();
    await show(water);
    const row = element().querySelector<HTMLElement>('.add-photo ion-item');
    expect(row.textContent.trim()).toBe('Add Photo');
    expect(row.getAttribute('button')).not.toBeNull();
    expect(element().querySelector('button.photo')).toBeNull();

    addPhoto.and.callFake(() => {
      fixture.componentRef.setInput('water', entry({ attachments: ['n.jpg'] }));
      return Promise.resolve(true);
    });
    row.click();
    await fixture.whenStable();

    expect(addPhoto).toHaveBeenCalledOnceWith(water);
    expect(element().querySelector('.add-photo')).toBeNull();
    expect(document.activeElement).toBe(
      element().querySelector('button.photo'),
    );
  });

  it('leaves the focus where it is when no photo was added', async () => {
    await show(entry());
    const row = element().querySelector<HTMLElement>('.add-photo ion-item');

    row.click();
    await fixture.whenStable();

    expect(addPhoto).toHaveBeenCalledTimes(1);
    expect(element().querySelector('.add-photo')).not.toBeNull();
  });

  it('offers no row to add a photo where it has one; its sheet changes it', async () => {
    await show(entry({ attachments: ['a.jpg'] }));
    expect(element().querySelector('.add-photo')).toBeNull();
  });

  it('beside the list, titles the column with the name as a heading of level 2', async () => {
    await show(entry(), 'water-pane-title');
    const title = element().querySelector('h2.title');
    expect(title?.id).toBe('water-pane-title');
    expect(element().querySelector('h1')).toBeNull();
  });

  it('sets the name 22/600 and the minerals in the digits font', async () => {
    await show(entry({ calcium: 40 }));
    element().style.setProperty('--bq-type-detail-name', '22px');
    element().style.setProperty('--bq-font-family-digits', 'Digits');

    const name = getComputedStyle(element().querySelector('h2.title'));
    expect(name.fontSize).toBe('22px');
    expect(name.fontWeight).toBe('600');
    expect(
      getComputedStyle(element().querySelector('.field-value')).fontFamily,
    ).toBe('Digits');
  });

  it('keeps a missing mineral and the line of use in the font of text', async () => {
    usage.set(new Map([['w1', { brews: 7 }]]));
    await show(entry({ calcium: 40 }));
    element().style.setProperty('--bq-font-family-digits', 'Digits');
    const fontOf = (selector: string) =>
      getComputedStyle(element().querySelector(`${selector} .field-value`))
        .fontFamily;

    expect(fontOf('[data-field="calcium"]')).toBe('Digits');
    expect(fontOf('[data-field="sodium"]')).not.toBe('Digits');
    expect(fontOf('.use')).not.toBe('Digits');
  });
});
