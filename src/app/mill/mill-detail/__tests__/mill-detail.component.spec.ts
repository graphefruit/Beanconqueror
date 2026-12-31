import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Mill } from '../../../../classes/mill/mill';
import { Settings } from '../../../../classes/settings/settings';
import { IMill, IMillBurr } from '../../../../interfaces/mill/iMill';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIImage } from '../../../../services/uiImage';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { freezeInDev } from '../../../../stores/core/read-only';
import { MillStore } from '../../../../stores/mills/mill.store';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { MillFormFocus } from '../../mill-form/mill-form.component';
import { MillDetailComponent } from '../mill-detail.component';

function entry(fields: Partial<IMill>) {
  const mill = new Mill();
  mill.config.uuid = 'df64';
  mill.config.unix_timestamp = 1;
  Object.assign(mill, fields);
  return freezeInDev(JSON.parse(JSON.stringify(mill)) as IMill);
}

function burr(uuid: string, values: Partial<IMillBurr> = {}): IMillBurr {
  return {
    config: { uuid, unix_timestamp: 10 },
    name: uuid,
    archived: false,
    ...values,
  };
}

function brew(at: number, values: Record<string, unknown> = {}) {
  return {
    config: { uuid: `b${at}`, unix_timestamp: at },
    mill: 'df64',
    bean: 'guji',
    method_of_preparation: 'v60',
    grind_size: '14',
    grind_weight: 18,
    rating: 0,
    ...values,
  };
}

describe('MillDetailComponent', () => {
  let brews: Record<string, unknown>[];
  let viewPhotos: jasmine.Spy;

  beforeEach(() => {
    brews = [];
    viewPhotos = jasmine.createSpy('viewPhotos').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [MillDetailComponent],
      providers: [
        provideTranslateService(),
        { provide: MillStore, useValue: { entries: signal([]) } },
        provideZonelessChangeDetection(),
        {
          provide: BrewUsageStore,
          useValue: {
            byMill: () =>
              new Map([
                [
                  'df64',
                  { brews: brews.length, lastBrew: brews[brews.length - 1] },
                ],
              ]),
            storedBrewsOf: () => brews,
          },
        },
        {
          provide: BeanStore,
          useValue: {
            entries: signal([{ config: { uuid: 'guji' }, name: 'Guji' }]),
          },
        },
        {
          provide: PreparationStore,
          useValue: {
            entries: signal([{ config: { uuid: 'v60' }, name: 'V60' }]),
          },
        },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: UIImage, useValue: { viewPhotos } },
        { provide: UIBrewHelper, useValue: {} },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(mill: ReturnType<typeof entry>) {
    const fixture = TestBed.createComponent(MillDetailComponent);
    fixture.componentRef.setInput('mill', mill);
    await fixture.whenStable();
    return fixture;
  }

  const texts = (element: HTMLElement, selector: string) =>
    [...element.querySelectorAll(selector)].map(
      (one) => one.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    );

  it('shows the values of the card and no photo area without a photo', async () => {
    brews = [brew(1), brew(2, { grind_size: '16' })];
    const fixture = await render(entry({ name: 'DF64', note: 'Two\nlines' }));
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.photo')).toBeNull();
    const values = texts(element, 'app-value-row .value');
    expect(values[0]).toBe('2');
    expect(values[2]).toBe('16');
    expect(texts(element, 'app-value-row .date')).toEqual([values[1]]);
    expect(element.querySelector('.note')?.textContent).toBe('Two\nlines');
    // No burrs section for a grinder with one set of burrs.
    expect(texts(element, 'h2')).not.toContain('Burrs');
  });

  it('shows the drawing of the grinder on sand without a photo, hidden from screen readers', async () => {
    let element = (
      await render(entry({ name: 'Niche Zero', model: 'niche-zero' }))
    ).nativeElement as HTMLElement;
    const art = element.querySelector('.art');
    expect(art?.getAttribute('aria-hidden')).toBe('true');
    expect(art?.querySelector('ion-icon')?.getAttribute('name')).toBe(
      'beanconqueror-mill-electric',
    );

    element = (await render(entry({ name: 'DF64', attachments: ['a.jpg'] })))
      .nativeElement as HTMLElement;
    expect(element.querySelector('.art')).toBeNull();
  });

  it('says below the name what the grinder is, not its scale', async () => {
    let fixture = await render(
      entry({ name: 'Niche Zero', model: 'niche-zero' }),
    );
    expect(texts(fixture.nativeElement as HTMLElement, '.meta')).toEqual([
      'Electric grinder',
    ]);

    fixture = await render(entry({ name: 'DF64' }));
    expect(texts(fixture.nativeElement as HTMLElement, '.meta')).toEqual([]);
  });

  it('shows the name below the bar, which names the kind, only when given one', async () => {
    let fixture = await render(entry({ name: 'Electric grinder' }));
    expect(texts(fixture.nativeElement as HTMLElement, 'h2.title')).toEqual([]);

    fixture = TestBed.createComponent(MillDetailComponent);
    fixture.componentRef.setInput('mill', entry({ name: 'Electric grinder' }));
    fixture.componentRef.setInput('heading', 'Electric grinder');
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('h1')).toBeNull();
    expect(texts(element, 'h2.title')).toEqual(['Electric grinder']);
    expect(element.querySelector('h2.title')?.hasAttribute('id')).toBeFalse();
  });

  it('names the column beside the list with the name below the photo', async () => {
    const fixture = TestBed.createComponent(MillDetailComponent);
    fixture.componentRef.setInput('mill', entry({ name: 'Electric grinder' }));
    fixture.componentRef.setInput('heading', 'Electric grinder');
    fixture.componentRef.setInput('titleId', 'mill-pane-title');
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')).toBeNull();
    const title = element.querySelector('h2#mill-pane-title');
    expect(title?.textContent?.trim()).toBe('Electric grinder');
    expect(title?.getAttribute('tabindex')).toBe('-1');
  });

  it('shows the first photo with a counter and opens the photo viewer', async () => {
    const fixture = await render(
      entry({ name: 'DF64', attachments: ['a.jpg', 'b.jpg'] }),
    );
    const element = fixture.nativeElement as HTMLElement;
    const photo = element.querySelector<HTMLButtonElement>('button.photo');

    expect(photo.getAttribute('aria-label')).toBe(
      'Photo 1 of 2 of the grinder DF64, show full screen',
    );
    expect(photo.querySelector('.count')?.textContent?.trim()).toBe('1 / 2');
    photo.click();
    expect(viewPhotos).toHaveBeenCalledTimes(1);
  });

  it('opens the form at the field of a value row', async () => {
    const fixture = await render(
      entry({
        name: 'DF64',
        has_adjustable_speed: true,
        speed_range: { min: 300, max: 1500, step: 50 },
        has_timer: false,
        grind_scale: { kind: 'clicks', step: 1, min: 0, max: 40 },
      }),
    );
    const asked: MillFormFocus[] = [];
    fixture.componentInstance.edit.subscribe((focus) => asked.push(focus));
    const element = fixture.nativeElement as HTMLElement;
    const rows = [
      ...element.querySelectorAll<HTMLElement>('ion-item[data-field]'),
    ];

    expect(texts(element, 'ion-item[data-field] .field-value')).toEqual([
      'Clicks 0 to 40',
      '300–1,500 rpm',
      'Off',
    ]);
    expect(rows[1].querySelector('.visually-hidden')?.textContent).toBe(
      'Speed, 300 to 1,500 revolutions per minute, Edit',
    );
    rows.forEach((row) => row.click());
    expect(asked).toEqual(['scale', 'speed', 'timer']);
  });

  it('lists the burrs from the second one on and opens the form at one', async () => {
    brews = [
      brew(5, { grind_size: '14', grind_weight: 1500 }),
      brew(9, { mill_burr: 'ssp', grind_size: '38', grind_weight: 18 }),
    ];
    const fixture = await render(
      entry({
        name: 'DF64',
        grind_scale: { kind: 'number', step: 1, min: 0, max: 90 },
        has_adjustable_speed: true,
        speed_range: { min: 300, max: 1500, step: 50 },
        has_timer: false,
        burrs: [
          burr('df64', { name: 'Original' }),
          burr('ssp', { name: 'SSP MP', installed_at: 6 }),
          burr('old', { name: 'Gen 1', archived: true }),
        ],
      }),
    );
    const asked: MillFormFocus[] = [];
    fixture.componentInstance.edit.subscribe((focus) => asked.push(focus));
    const element = fixture.nativeElement as HTMLElement;

    expect(texts(element, 'h2')).toContain('Burrs');
    expect(texts(element, 'ion-item:has(.mark) .visually-hidden')).toEqual([
      'Original, 1 brew, last 14, 1.5 kg ground, Edit',
      'SSP MP, installed, 1 brew, last 38, 0.0 kg ground, Edit',
      'Gen 1, archived, Edit',
    ]);
    expect(element.querySelectorAll('.mark.on').length).toBe(1);
    element.querySelectorAll<HTMLElement>('ion-item:has(.mark)')[1].click();
    expect(asked).toEqual(['burr:ssp']);
    // Scale and speed are the grinder's, whatever burrs are in.
    expect(texts(element, 'ion-item[data-field] .field-value')).toEqual([
      'Number 0 to 90',
      '300–1,500 rpm',
      'Off',
    ]);
  });

  it('offers changing the burrs from two active ones on', async () => {
    const withOld = (archived: boolean) =>
      entry({ name: 'DF64', burrs: [burr('df64'), burr('old', { archived })] });
    let fixture = await render(withOld(true));
    const row = () =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
        '.change-burrs',
      );
    expect(row()).toBeNull();

    fixture = await render(withOld(false));
    const asked = jasmine.createSpy('asked');
    fixture.componentInstance.changeBurrs.subscribe(asked);
    expect(row().textContent?.trim()).toBe('Change burrs');
    row().click();
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('shows the last grind size of burrs in the language of the app', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', en);
    translate.use('de');
    brews = [brew(5, { mill_burr: 'ssp', grind_size: '2.6' })];
    const fixture = await render(
      entry({
        name: 'DF64',
        grind_scale: { kind: 'number', step: 0.1, min: 0, max: 10 },
        burrs: [burr('df64', { name: 'Original' }), burr('ssp')],
      }),
    );
    const element = fixture.nativeElement as HTMLElement;

    expect(texts(element, 'ion-item:has(.mark) .visually-hidden')[1]).toContain(
      'last 2,6',
    );
  });
});
