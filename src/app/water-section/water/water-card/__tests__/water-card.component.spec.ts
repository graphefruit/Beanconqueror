import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { Water } from '../../../../../classes/water/water';
import { WATER_TYPES } from '../../../../../enums/water/waterTypes';
import { WATER_UNIT } from '../../../../../enums/water/waterUnit';
import { IWater } from '../../../../../interfaces/water/iWater';
import { UIFileHelper } from '../../../../../services/uiFileHelper';
import { BrewUsageStore } from '../../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../../stores/core/read-only';
import { WaterWording } from '../../water-wording';
import { WaterCardComponent } from '../water-card.component';

function tap(fields: Partial<IWater> = {}): DeepReadonly<IWater> {
  const water = new Water();
  water.name = 'Leitungswasser';
  water.config.uuid = 'w1';
  Object.assign(water, fields);
  return JSON.parse(JSON.stringify(water)) as IWater;
}

/** Unix seconds of noon `days` before today. */
function daysAgo(days: number): number {
  return moment().startOf('day').subtract(days, 'days').add(12, 'hours').unix();
}

describe('WaterCardComponent', () => {
  let fixture: ComponentFixture<WaterCardComponent>;
  const usage = signal(new Map<string, object>());

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  /** The line below the name, its parts joined as they are shown. */
  function sub(): string {
    return [...element().querySelectorAll('.sub .part')]
      .map((part) => part.textContent.replace(/\u00a0/g, ' '))
      .join(' · ');
  }

  /** The name of the button: the title and what is said after it. */
  function said(): string {
    return element()
      .querySelector('button.head .title')
      .textContent.replace(/\u00a0/g, ' ');
  }

  function facts(): string[] {
    return [...element().querySelectorAll('.bq-facts > div')].map(
      (row) =>
        `${row.querySelector('dt').textContent}: ${row.querySelector('dd [aria-hidden]').textContent}`,
    );
  }

  async function show(water: DeepReadonly<IWater>, expanded = false) {
    fixture = TestBed.createComponent(WaterCardComponent);
    fixture.componentRef.setInput('water', water);
    fixture.componentRef.setInput('expanded', expanded);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    usage.set(new Map());
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: BrewUsageStore, useValue: { byWater: usage } },
        {
          provide: UIFileHelper,
          useValue: { getInternalFileSrc: () => Promise.resolve(undefined) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      WATER_GH_SHORT: 'GH',
      WATER_KH_SHORT: 'KH',
      WATER_UNIT_PPM_SHORT: 'ppm',
      WATER_UNIT_SAY_PPM: 'ppm als Calciumcarbonat',
      WATER_UNIT_SAY_MG_L: 'Milligramm pro Liter',
      WATER_UNIT_SAY_TDS: 'ppm',
      WATER_SECTION: {
        WATER: {
          GENERAL_HARDNESS: 'Gesamthärte',
          TOTAL_ALKALINITY: 'Karbonathärte',
          TDS: 'Gelöste Stoffe',
          CALCIUM: 'Calcium',
          MAGNESIUM: 'Magnesium',
          WATER_UNIT: { MG_L: 'mg/L', DH: '°dH' },
        },
      },
      MILL_CARD_SAY_ARCHIVED: 'archiviert',
      PREPARATION_LIST_BREWS_ONE: '{{count}} Brühung',
      PREPARATION_LIST_BREWS_OTHER: '{{count}} Brühungen',
      PREPARATION_LIST_TODAY: 'heute',
      PREPARATION_LIST_YESTERDAY: 'gestern',
      PREPARATION_LIST_DATE: 'D. MMM',
      PREPARATION_LIST_DATE_YEAR: 'D. MMM YYYY',
      LAST_USE: 'Zuletzt benutzt',
      EDIT: 'Bearbeiten',
      DETAIL: 'Details',
      WATER_UNARCHIVE: 'Zurückholen',
    });
    translate.use('de');
  });

  it('names hardness, alkalinity and brews below the name', async () => {
    usage.set(new Map([['w1', { brews: 1312, lastBrew: {} }]]));
    await show(
      tap({
        general_hardness: 150,
        general_hardness_type: 'PPM' as WATER_UNIT,
        total_alkalinity: 125,
        total_alkalinity_type: 'PPM' as WATER_UNIT,
      }),
    );

    expect(sub()).toBe('GH 150 · KH 125 ppm · 1.312 Brühungen');
    expect(said()).toBe(
      'Leitungswasser, Gesamthärte 150 ppm als Calciumcarbonat, Karbonathärte 125 ppm als Calciumcarbonat, 1.312 Brühungen',
    );
    expect(element().getAttribute('data-water')).toBe('w1');
  });

  /** The tile before the name: drawing, picture of the app and photo. */
  function tile(): { icon: string; image?: string; photo: boolean } {
    const thumb = element().querySelector('app-thumb');
    const image = thumb.querySelector('img')?.getAttribute('src');
    return {
      icon: thumb.querySelector('ion-icon').getAttribute('name'),
      ...(image ? { image } : {}),
      photo: thumb.querySelector('async-image') !== null,
    };
  }

  it('always shows a tile, hidden from screen readers', async () => {
    await show(tap({ type: WATER_TYPES.CUSTOM_WATER }));

    expect(
      element().querySelector('app-thumb').getAttribute('aria-hidden'),
    ).toBe('true');
    expect(tile()).toEqual({
      icon: 'beanconqueror-nodo-droplet',
      photo: false,
    });
  });

  it('shows the picture of its profile, an own photo before it', async () => {
    await show(tap({ type: WATER_TYPES.THIRD_WAVE_WATER_LOW_ACID_PROFILE }));
    expect(tile()).toEqual({
      icon: 'beanconqueror-nodo-droplet',
      image: 'assets/img/water-presets/third-wave-water-low-acid-profile.png',
      photo: false,
    });

    await show(tap({ type: WATER_TYPES.EMPIRICAL_WATER_GLACIAL }));
    expect(tile()).toEqual({
      icon: 'beanconqueror-nodo-droplet',
      image: 'assets/img/water-presets/empirical-water-glacial.png',
      photo: false,
    });

    await show(
      tap({
        type: WATER_TYPES.EMPIRICAL_WATER_GLACIAL,
        attachments: ['water.jpg'],
      }),
    );
    expect(tile()).toEqual({ icon: 'beanconqueror-nodo-droplet', photo: true });
  });

  it('shows only what is known, and says an archived water is archived', async () => {
    await show(tap({ finished: true }));

    expect(element().querySelector('.sub')).toBeNull();
    expect(said()).toBe('Leitungswasser, archiviert');
  });

  it('opened, offers Edit and Details and shows dissolved solids, minerals and the last use', async () => {
    usage.set(
      new Map([
        [
          'w1',
          { brews: 2, lastBrew: { config: { unix_timestamp: daysAgo(1) } } },
        ],
      ]),
    );
    await show(
      tap({
        tds: 150,
        calcium: 40,
        calcium_type: 'MG_L' as WATER_UNIT,
      }),
      true,
    );

    const buttons = [
      ...element().querySelectorAll('app-card-actions button'),
    ].map((button) => button.textContent.trim());
    expect(buttons.slice(0, 2)).toEqual(['Bearbeiten', 'Details']);
    expect(facts()).toEqual([
      'Gelöste Stoffe: 150 ppm',
      'Calcium: 40 mg/L',
      'Zuletzt benutzt: gestern',
    ]);
    // Each value is said with its unit in words.
    expect(
      element().querySelector('.bq-facts dd .visually-hidden').textContent,
    ).toBe('150 ppm');
  });

  it('shows neither actions nor values while closed, nor works them out', async () => {
    usage.set(new Map([['w1', { brews: 2, lastBrew: {} }]]));
    const lastUsed = spyOn(TestBed.inject(WaterWording), 'lastUsed');
    await show(tap({ tds: 150 }));
    expect(element().querySelector('app-card-actions')).toBeNull();
    expect(element().querySelector('.bq-facts')).toBeNull();
    expect(lastUsed).not.toHaveBeenCalled();
  });

  it('opens the sheet on "…" and passes on the buttons and the tap', async () => {
    await show(tap(), true);
    const card = fixture.componentInstance;
    const more = jasmine.createSpy('more');
    const action = jasmine.createSpy('action');
    const toggled = jasmine.createSpy('toggled');
    card.more.subscribe(more);
    card.action.subscribe(action);
    card.toggled.subscribe(toggled);

    const buttons = element().querySelectorAll<HTMLButtonElement>(
      'app-card-actions button',
    );
    buttons[1].click();
    buttons[buttons.length - 1].click();
    element().querySelector<HTMLButtonElement>('button.head').click();

    expect(action).toHaveBeenCalledOnceWith('DETAIL');
    expect(more).toHaveBeenCalledTimes(1);
    expect(toggled).toHaveBeenCalledTimes(1);
  });

  it('offers restoring in place of the details on an archived card', async () => {
    await show(tap({ finished: true }), true);
    const action = jasmine.createSpy('action');
    fixture.componentInstance.action.subscribe(action);

    const buttons = element().querySelectorAll<HTMLButtonElement>(
      'app-card-actions button',
    );
    expect(buttons[1].textContent?.trim()).toBe('Zurückholen');
    buttons[1].click();
    expect(action).toHaveBeenCalledOnceWith('UNARCHIVE');
  });

  it('puts the actions after the values, as the last line of an open card', async () => {
    await show(tap({ tds: 150 }), true);

    const actions = element().querySelector('app-card-actions');
    const list = element().querySelector('.bq-facts');
    expect(
      actions.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
  });

  it('opens the sheet of "…" on a long press', async () => {
    await show(tap());
    let more = 0;
    fixture.componentInstance.more.subscribe(() => more++);

    fixture.debugElement
      .query((node) => node.name === 'app-list-row')
      .triggerEventHandler('held');

    expect(more).toBe(1);
  });
});
