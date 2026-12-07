import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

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
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: BrewUsageStore, useValue: { byWater: usage } },
        { provide: UIImage, useValue: { viewPhotos } },
        { provide: UIBrewHelper, useValue: { showAssociatedBrews } },
        { provide: UIAnalytics, useValue: { trackEvent } },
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
      WATER_NO_VALUE: 'no value',
      WATER_BREWS_WITH: 'Brews with this water',
      WATER_TYPE_PURE_COFFEE_WATER: 'Pure Coffee Water',
      WATER_DETAIL_PHOTO_SAY: 'Photo 1 of {{count}} of the water {{name}}',
      WATER_SECTION: {
        WATER: {
          CALCIUM: 'Calcium (Ca)',
          SODIUM: 'Sodium (Na)',
          WATER_UNIT: { MG_L: 'mg/L', DH: '°dH' },
        },
      },
      PREPARATION_LIST_BREWS_OTHER: '{{count}} brews',
      PREPARATION_LIST_TODAY: 'today',
      PREPARATION_LIST_DATE: 'MMM D',
      PREPARATION_LIST_DATE_YEAR: 'MMM D, YYYY',
      MILL_CARD_SAY_LAST: 'last used {{date}}',
      EDIT: 'Edit',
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

    const values = [...element().querySelectorAll('app-value-row .value')].map(
      (value) => value.textContent,
    );
    expect(values).toEqual(['8.5 °dH', '–', '150 ppm']);
    expect(element().querySelector('h1.title')?.textContent).toBe('Tap water');
    // A custom water names no profile.
    expect(element().querySelector('.meta')).toBeNull();
  });

  it('names the profile a water was made from', async () => {
    await show(entry({ type: WATER_TYPES.PURE_COFFEE_WATER }));
    expect(element().querySelector('.meta')?.textContent).toBe(
      'Pure Coffee Water',
    );
  });

  it('lists every mineral as a row that opens the form at its value', async () => {
    await show(entry({ calcium: 40, calcium_type: 'MG_L' as WATER_UNIT }));
    const edit = jasmine.createSpy('edit');
    fixture.componentInstance.edit.subscribe(edit);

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
      'Calcium (Ca), 40 milligrams per litre, Edit',
    );
    expect(rows[2].querySelector('.visually-hidden')?.textContent).toBe(
      'Sodium (Na), no value, Edit',
    );
    expect(rows[2].querySelector('.field-value')?.textContent).toBe('–');

    rows[1].click();
    expect(edit).toHaveBeenCalledOnceWith('magnesium');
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
    expect(row.querySelector('.field-value')?.textContent).toBe('13 · today');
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

  it('beside the list, titles the column with the name as a heading of level 2', async () => {
    await show(entry(), 'water-pane-title');
    const title = element().querySelector('h2.title');
    expect(title?.id).toBe('water-pane-title');
    expect(element().querySelector('h1')).toBeNull();
  });
});
