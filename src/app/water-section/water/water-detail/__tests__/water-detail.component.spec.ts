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
      NAV_BREWS: 'Brews',
      WATER_NO_VALUES_FOR: 'No value: {{names}}',
      WATER_DETAIL_USED: '{{amount}} used',
      EQUIPMENT_DETAIL_BREWS_SCREEN_READER: 'Brews, {{brewCount}}',
      WATER_DETAIL_BREWS_LAST_SCREEN_READER:
        'Brews, {{brewCount}}, last used {{lastUse}}',
      WATER_DETAIL_BREWS_LITRES_SCREEN_READER:
        'Brews, {{brewCount}}, litres used: {{litres}}',
      WATER_DETAIL_BREWS_LAST_LITRES_SCREEN_READER:
        'Brews, {{brewCount}}, last used {{lastUse}}, litres used: {{litres}}',
      WATER_TYPE_PURE_COFFEE_WATER: 'Pure Coffee Water',
      WATER_DETAIL_PHOTO_SAY: 'Photo 1 of {{count}} of the water {{name}}',
      WATER_SECTION: {
        WATER: {
          CALCIUM: 'Calcium',
          MAGNESIUM: 'Magnesium',
          POTASSIUM: 'Potassium',
          CHLORIDE: 'Chloride',
          SULFATE: 'Sulfate',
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

  const shownValues = () =>
    [...element().querySelectorAll('app-value-row .value [aria-hidden]')].map(
      (value) => value.textContent,
    );
  const group = (name: string) =>
    element().querySelector<HTMLElement>(`[data-group="${name}"]`);
  const minerals = () =>
    [...group('minerals').querySelectorAll('.bq-card-value')].map((cell) =>
      [...cell.querySelectorAll('dt, dd > :first-child')]
        .map((one) => one.textContent.replaceAll('\u00a0', ' ').trim())
        .join(': '),
    );
  const brewsRow = () => element().querySelector<HTMLElement>('.brews');

  it('shows hardness, alkalinity and dissolved solids in its head, a dash for what is not known', async () => {
    await show(
      entry({
        general_hardness: 8.5,
        general_hardness_type: 'DH' as WATER_UNIT,
        tds: 150,
      }),
    );

    expect(element().querySelector('app-detail-head app-value-row')).not.toBe(
      null,
    );
    expect(shownValues()).toEqual(['8.5\u00a0°dH', '–', '150\u00a0ppm']);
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
    expect(
      element().querySelector('app-detail-head h2')?.textContent?.trim(),
    ).toBe('Tap water');
    // A custom water names no profile.
    expect(element().querySelector('p.lines')).toBeNull();
  });

  it('names the profile a water was made from, unless its name does', async () => {
    await show(entry({ type: WATER_TYPES.PURE_COFFEE_WATER }));
    expect(element().querySelector('p.lines')?.textContent?.trim()).toBe(
      'Pure Coffee Water',
    );

    await show(
      entry({ type: WATER_TYPES.PURE_COFFEE_WATER, name: 'Pure Coffee Water' }),
    );
    expect(element().querySelector('p.lines')).toBeNull();
  });

  it('has its photo, else the pack of its profile, else a drop in its head', async () => {
    const thumb = () => element().querySelector('app-detail-head app-thumb');
    const look = () => [
      !!thumb().querySelector('async-image'),
      thumb().querySelector('img')?.getAttribute('src'),
      thumb().querySelector('ion-icon')?.getAttribute('name'),
    ];
    const type = WATER_TYPES.PURE_COFFEE_WATER;
    const drop = 'beanconqueror-nodo-droplet';

    const pack = 'assets/img/water-presets/pure-coffee-water.png';

    await show(entry({ type, attachments: ['gone.jpg'] }));
    // In place of the photo, whose file is gone.
    expect(look()).toEqual([true, pack, drop]);
    await show(entry({ type }));
    expect(look()).toEqual([false, pack, drop]);
    await show(entry());
    expect(look()).toEqual([false, undefined, drop]);
  });

  it('tells where the alkalinity stands against the SCA recommendation, only outside it', async () => {
    await show(
      entry({
        total_alkalinity: 125,
        total_alkalinity_type: 'PPM' as WATER_UNIT,
      }),
    );
    expect(element().querySelector('p.hint span')?.textContent).toBe(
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
    expect(element().querySelector('p.hint span')?.textContent).toBe(
      'KH below the SCA recommendation (2.2–4.2\u00a0°dH)',
    );
    expect(
      element().querySelector('p.hint .visually-hidden')?.textContent,
    ).toBe(
      'KH below the SCA recommendation (2.2 to 4.2 degrees of German hardness)',
    );

    await show(
      entry({
        total_alkalinity: 60,
        total_alkalinity_type: 'PPM' as WATER_UNIT,
      }),
    );
    expect(element().querySelector('p.hint')).toBeNull();
  });

  const inMgL = Object.fromEntries(
    ['calcium', 'magnesium', 'sodium', 'potassium', 'chloride', 'sulfate'].map(
      (field) => [`${field}_type`, 'MG_L'],
    ),
  ) as Partial<IWater>;

  it('shows the minerals with a value, the unit they share once in the heading, and names the others', async () => {
    await show(entry({ calcium: 40, sodium: 6, ...inMgL }));

    expect(minerals()).toEqual(['Calcium: 40', 'Sodium: 6']);
    expect(
      group('minerals').querySelector('dd .visually-hidden')?.textContent,
    ).toBe('40 milligrams per litre');
    expect(
      group('minerals').querySelector('.missing')?.textContent?.trim(),
    ).toBe('No value: Magnesium, Potassium, Chloride, Sulfate');
    // Values, not buttons: changed through Edit.
    expect(group('minerals').querySelector('button')).toBeNull();
    const title = group('minerals').querySelector('h2');
    expect(
      title.querySelector('[aria-hidden=true]:not(ion-icon)')?.textContent,
    ).toBe('Minerals\u00a0· mg/L');
    expect(title.querySelector('.visually-hidden')?.textContent).toBe(
      'Minerals in milligrams per litre',
    );
  });

  it('names the unit at each mineral where they have different ones', async () => {
    await show(
      entry({
        calcium: 40,
        sodium: 2,
        ...inMgL,
        sodium_type: 'DH' as WATER_UNIT,
      }),
    );
    expect(minerals()).toEqual(['Calcium: 40 mg/L', 'Sodium: 2 °dH']);
  });

  it('names no mineral as missing where all are there, and shows none where none is', async () => {
    const all = {
      calcium: 1,
      magnesium: 2,
      sodium: 3,
      potassium: 4,
      chloride: 5,
      sulfate: 6,
    };
    await show(entry({ ...all, ...inMgL }));
    expect(minerals().length).toBe(6);
    expect(group('minerals').querySelector('.missing')).toBeNull();

    await show(entry(inMgL));
    expect(minerals()).toEqual([]);
    expect(group('minerals').querySelector('.missing')).not.toBeNull();
    // No unit without a value it belongs to.
    expect(group('minerals').querySelector('h2').textContent).not.toContain(
      'mg/L',
    );
  });

  it('reads a value an older version stored as text, and none that is no number', async () => {
    await show(
      entry({
        ...inMgL,
        calcium: '12,5' as unknown as number,
        sodium: null,
        general_hardness: 'soft' as unknown as number,
      }),
    );
    expect(minerals()).toEqual(['Calcium: 12.5']);
    expect(shownValues()[0]).toBe('–');
  });

  it('leads to its brews, with their last use and the litres used, where it has some', async () => {
    await show(entry());
    expect(brewsRow()).toBeNull();

    const lastBrew = {
      config: { unix_timestamp: Math.floor(Date.now() / 1000) },
    };
    usage.set(new Map([['w1', { brews: 13, lastBrew, quantity: 38_420 }]]));
    fixture.detectChanges();
    expect(brewsRow().querySelector('.name')?.textContent).toBe('Brews');
    expect(brewsRow().querySelector('.hint')?.textContent).toBe(
      'last used today\u00a0· 38.4\u00a0l used',
    );
    expect(brewsRow().querySelector('.bq-figure')?.textContent).toBe('13');
    // One sentence, and nothing of what is shown beside it.
    const said = () =>
      [...brewsRow().querySelectorAll('ion-label > :not([aria-hidden])')].map(
        (one) => one.textContent,
      );
    expect(said()).toEqual(['Brews, 13, last used today, litres used: 38.4']);

    brewsRow().click();
    expect(showAssociatedBrews).toHaveBeenCalledOnceWith('w1', 'water');

    // Less than 50 g would read "0 l".
    usage.set(new Map([['w1', { brews: 1, lastBrew, quantity: 49 }]]));
    fixture.detectChanges();
    expect(brewsRow().querySelector('.hint')?.textContent).toBe(
      'last used today',
    );
    expect(said()).toEqual(['Brews, 1, last used today']);

    // A brew without its time, as from a damaged import.
    for (const [quantity, sentence] of [
      [300, 'Brews, 2, litres used: 0.3'],
      [0, 'Brews, 2'],
    ] as const) {
      usage.set(new Map([['w1', { brews: 2, lastBrew: {}, quantity }]]));
      fixture.detectChanges();
      expect(said()).toEqual([sentence]);
    }
  });

  it('shows the first photo, which opens all of them, and the note', async () => {
    await show(entry({ attachments: ['a.jpg', 'b.jpg'], note: 'Filtered' }));

    const photo = element().querySelector<HTMLButtonElement>('button.photo');
    expect(photo.getAttribute('aria-label')).toBe(
      'Photo 1 of 2 of the water Tap water',
    );
    expect(photo.querySelector('.count')?.getAttribute('data-text')).toBe(
      '1 / 2',
    );
    photo.click();
    await fixture.whenStable();
    expect(viewPhotos).toHaveBeenCalledTimes(1);
    expect(trackEvent).toHaveBeenCalledWith('WATER', 'PHOTO_VIEW');
    expect(element().querySelector('.note')?.textContent).toBe('Filtered');
  });

  it('adds a photo without the form where it has none, and then moves the focus to it', async () => {
    const water = entry();
    await show(water);
    const row = element().querySelector<HTMLElement>('.add-photo');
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
    const row = element().querySelector<HTMLElement>('.add-photo');

    row.click();
    await fixture.whenStable();

    expect(addPhoto).toHaveBeenCalledTimes(1);
    expect(element().querySelector('.add-photo')).not.toBeNull();
  });

  it('offers no row to add a photo where it has one; its sheet changes it', async () => {
    await show(entry({ attachments: ['a.jpg'] }));
    expect(element().querySelector('.add-photo')).toBeNull();
  });

  it('offers to add a photo also where it shows the pack of its profile', async () => {
    await show(entry({ type: WATER_TYPES.PURE_COFFEE_WATER }));
    expect(element().querySelector('.add-photo')).not.toBeNull();
  });

  it('beside the list, titles the column with the name as a heading of level 2', async () => {
    await show(entry(), 'water-pane-title');
    const title = element().querySelector('app-detail-head h2');
    expect(title?.id).toBe('water-pane-title');
    expect(element().querySelector('h1')).toBeNull();
  });
});
