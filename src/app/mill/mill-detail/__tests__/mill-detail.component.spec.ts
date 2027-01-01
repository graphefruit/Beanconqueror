import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { refreshTextScale } from '../../../../classes/angular/text-scale';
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

const headings = (element: HTMLElement) =>
  [...element.querySelectorAll('h1, h2, h3, h4, h5')].map(
    (one) => `${one.tagName} ${one.textContent?.trim()}`,
  );

describe('MillDetailComponent', () => {
  let brews: Record<string, unknown>[];
  let viewPhotos: jasmine.Spy;
  let beans: ReturnType<typeof signal<object[]>>;

  beforeEach(() => {
    brews = [];
    beans = signal([{ config: { uuid: 'guji' }, name: 'Guji' }]);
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
              new Map(
                brews.length === 0
                  ? []
                  : [
                      [
                        'df64',
                        {
                          brews: brews.length,
                          beans: new Set(brews.map((one) => one.bean)),
                          grindWeight: brews.reduce(
                            (sum, one) => sum + Number(one.grind_weight),
                            0,
                          ),
                          lastBrew: brews[brews.length - 1],
                        },
                      ],
                    ],
              ),
            storedBrewsOf: () => brews,
          },
        },
        {
          provide: BeanStore,
          useValue: { entries: beans },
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

  const label = 'app-value-row .label';
  const shownValues = (element: HTMLElement) =>
    texts(element, 'app-value-row .value > [aria-hidden], app-value-row .date');

  it('shows brews, last grind size and last use in the head, and below what was ground', async () => {
    brews = [
      brew(1, { bean: 'kenia', grind_weight: 12_000 }),
      brew(2, { grind_size: '16', mill_speed: 900, grind_weight: 400 }),
    ];
    const fixture = await render(
      entry({
        name: 'DF64',
        note: 'Two\nlines',
        grind_scale: { kind: 'clicks', step: 1, min: 0, max: 40 },
      }),
    );
    const element = fixture.nativeElement as HTMLElement;

    expect(texts(element, label)).toEqual([
      'Brews',
      'Last grind setting',
      'Last used',
    ]);
    expect(texts(element, '.value')[0]).toBe('2');
    expect(shownValues(element)[0]).toBe('16 clicks');
    expect(texts(element, '.value .visually-hidden')).toEqual(['16 clicks']);
    // The speed of that brew, quiet below its grind size.
    expect(texts(element, 'app-value-row .note > *')).toEqual([
      '900 rpm',
      '900 revolutions per minute',
    ]);
    expect(texts(element, '.used')).toEqual(['2 beans · 12.4 kg ground']);
    expect(element.querySelector('.note p, p.note')?.textContent).toBe(
      'Two\nlines',
    );
    // No burrs section for a grinder with one set of burrs.
    expect(headings(element)).toEqual([
      'H2 DF64',
      'H2 Grind size per bean',
      'H2 Scale and brewing',
      'H2 Notes',
    ]);
  });

  it('counts the beans of all its brews, an archived one among them', async () => {
    beans.update((all) => [
      ...all,
      { config: { uuid: 'kenia' }, name: 'Kenia' },
      { config: { uuid: 'past' }, name: 'Past', finished: true },
    ]);
    brews = [
      brew(1, { bean: 'past', grind_weight: 10 }),
      brew(2, { bean: 'kenia', grind_weight: 10 }),
      brew(3, { grind_weight: 10 }),
    ];
    const element = (await render(entry({ name: 'DF64' })))
      .nativeElement as HTMLElement;

    expect(texts(element, '.used')).toEqual(['3 beans']);
  });

  it('names no kilograms below 50 g and no speed without one', async () => {
    brews = [brew(1, { grind_weight: 49, mill_speed: 0 })];
    const element = (await render(entry({ name: 'DF64' })))
      .nativeElement as HTMLElement;

    expect(texts(element, '.used')).toEqual(['1 bean']);
    expect(element.querySelector('app-value-row .note')).toBeNull();
  });

  it('gives a long grind size in words the width of the head, with its speed', async () => {
    brews = [brew(1, { grind_size: 'between 3 and 4', mill_speed: 900 })];
    const element = (await render(entry({ name: 'DF64' })))
      .nativeElement as HTMLElement;

    expect(texts(element, label)).toEqual(['Brews', 'Last used']);
    expect(texts(element, '.long .value')).toEqual(['between 3 and 4']);
    expect(texts(element, '.long .label')).toEqual([
      'Last grind setting',
      '900 rpm',
    ]);
  });

  it('says "0 brews" below the name of a grinder never used, and shows no values', async () => {
    const element = (await render(entry({ name: 'DF64' })))
      .nativeElement as HTMLElement;

    expect(texts(element, '.lines')).toEqual(['0 brews']);
    expect(element.querySelector('app-value-row, .used, .long')).toBeNull();
  });

  it('shows the drawing of the grinder without a photo, hidden from screen readers', async () => {
    const element = (
      await render(entry({ name: 'Niche Zero', model: 'niche-zero' }))
    ).nativeElement as HTMLElement;
    const thumb = element.querySelector('app-thumb');

    expect(thumb?.getAttribute('aria-hidden')).toBe('true');
    expect(thumb?.querySelector('ion-icon')?.getAttribute('name')).toBe(
      'beanconqueror-mill-electric',
    );
    expect(element.querySelector('button.photo')).toBeNull();
  });

  it('says below the name what the grinder is, not its scale, and that it is archived', async () => {
    brews = [brew(1)];
    const line = async (mill: ReturnType<typeof entry>) =>
      texts((await render(mill)).nativeElement as HTMLElement, '.lines');

    expect(
      await line(entry({ name: 'Niche Zero', model: 'niche-zero' })),
    ).toEqual(['Electric grinder']);
    expect(await line(entry({ name: 'DF64' }))).toEqual([]);
    expect(await line(entry({ name: 'DF64', finished: true }))).toEqual([
      'archived',
    ]);
  });

  it('names the column beside the list with the name in the head', async () => {
    const fixture = TestBed.createComponent(MillDetailComponent);
    fixture.componentRef.setInput('mill', entry({ name: 'Electric grinder' }));
    fixture.componentRef.setInput('titleId', 'mill-pane-title');
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')).toBeNull();
    expect(texts(element, 'h2#mill-pane-title')).toEqual(['Electric grinder']);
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
    expect(photo.closest('[aria-hidden="true"]')).toBeNull();
    expect(photo.querySelector('.count')?.getAttribute('data-text')).toBe(
      '1 / 2',
    );
    photo.click();
    expect(viewPhotos).toHaveBeenCalledTimes(1);
  });

  it('opens the photos by a word at large text, where the picture has gone', async () => {
    const mill = entry({ name: 'DF64', attachments: ['a.jpg'] });
    const word = (host: HTMLElement) =>
      host.querySelector<HTMLButtonElement>('button.photos');
    let element = (await render(mill)).nativeElement as HTMLElement;
    expect(word(element)).toBeNull();

    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    try {
      element = (await render(mill)).nativeElement as HTMLElement;
      expect(word(element).textContent.trim()).toBe('Photos');
      expect(word(element).getAttribute('aria-label')).toMatch(
        /^Photos .*DF64/,
      );
      word(element).click();
      expect(viewPhotos).toHaveBeenCalledTimes(1);
    } finally {
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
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
    expect(texts(element, 'ion-item.burr .visually-hidden')).toEqual([
      'Original, 1 brew, last 14, 1.5 kg ground, Edit',
      'SSP MP, installed, 1 brew, last 38, Edit',
      'Gen 1, archived, Edit',
    ]);
    // The word says it, not the dot alone.
    expect(texts(element, '.on')).toEqual(['installed']);
    expect(texts(element, 'ion-item.burr .hint')).toEqual([
      '1 brew · 1.5 kg ground',
      'installed · 1 brew',
      'archived',
    ]);
    expect(texts(element, 'ion-item.burr .last')).toEqual([
      'last 14',
      'last 38',
    ]);
    element.querySelectorAll<HTMLElement>('ion-item.burr')[1].click();
    expect(asked).toEqual(['burr:ssp']);
    // Scale and speed are the grinder's, whatever burrs are in.
    expect(texts(element, 'ion-item[data-field] .field-value')).toEqual([
      'Number 0 to 90',
      '300–1,500 rpm',
      'Off',
    ]);
  });

  it('puts a last grind size in many words below the burrs, not a number stored with its unit', async () => {
    brews = [
      brew(5, { grind_size: '24.0 clicks' }),
      brew(9, { mill_burr: 'ssp', grind_size: 'between 3 and 4' }),
    ];
    const element = (
      await render(
        entry({
          name: 'DF64',
          grind_scale: { kind: 'clicks', step: 1, min: 0, max: 40 },
          burrs: [burr('df64'), burr('ssp')],
        }),
      )
    ).nativeElement as HTMLElement;

    expect(texts(element, '.burr .last')).toEqual([
      'last 24',
      'last between 3 and 4',
    ]);
    expect(texts(element, '.burr .wordy .last')).toEqual([
      'last between 3 and 4',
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

    expect(texts(element, 'ion-item.burr .visually-hidden')[1]).toContain(
      'last 2,6',
    );
  });
});
