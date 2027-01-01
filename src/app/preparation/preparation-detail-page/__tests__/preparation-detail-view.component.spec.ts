import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import en from '../../../../assets/i18n/en.json';
import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIImage } from '../../../../services/uiImage';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { BREW_ORDER_FIELDS } from '../../../../stores/brews/brew-field-order-rules';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { freezeInDev } from '../../../../stores/core/read-only';
import { MillStore } from '../../../../stores/mills/mill.store';
import { storedPreparation } from '../../../../stores/preparations/__tests__/preparation-fixtures';
import { MachinePower } from '../../../../stores/preparations/preparation-device-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { HEADING_OFFSET } from '../../../settings/group/section-title.component';
import { PreparationDetailViewComponent } from '../preparation-detail-view.component';

const NOW = moment('2026-12-05T12:00:00');
const TODAY = NOW.clone().hour(7).minute(10).unix();
const YESTERDAY = NOW.clone().subtract(1, 'day').hour(7).minute(10).unix();

function v60(fields: Partial<IPreparation> = {}) {
  return freezeInDev(
    storedPreparation('v60', {
      name: 'V60 02',
      type: PREPARATION_TYPES.V60,
      style_type: PREPARATION_STYLE_TYPE.POUR_OVER,
      note: 'Rinse the paper.\nStir twice.',
      tools: [
        {
          name: 'Paper 02',
          archived: false,
          config: { uuid: 'paper', unix_timestamp: 1 },
        },
        {
          name: 'Old dripper',
          archived: true,
          config: { uuid: 'old', unix_timestamp: 1 },
        },
      ],
      ...fields,
    }),
  );
}

function brew(uuid: string, at: number, values: Record<string, unknown>) {
  return {
    config: { uuid, unix_timestamp: at },
    method_of_preparation: 'v60',
    bean: 'kenia',
    grind_weight: 15,
    brew_quantity: 250,
    brew_time: 165,
    grind_size: '24',
    method_of_preparation_tools: ['paper'],
    ...values,
  };
}

describe('PreparationDetailViewComponent', () => {
  let brews: Record<string, unknown>[];
  let headingOffset: number;
  let quantity: number;
  let grindWeight: number;
  let settings: Settings;
  let detailBrew: jasmine.Spy;
  let viewPhotos: jasmine.Spy;

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(NOW.toDate());
    settings = new Settings();
    headingOffset = 0;
    quantity = 41_200;
    grindWeight = 6200;
    brews = [
      brew('b1', YESTERDAY, { rating: 4.5 }),
      brew('b2', TODAY, { rating: 3, bean: 'brazil' }),
    ];
    detailBrew = jasmine.createSpy('detailBrew').and.resolveTo();
    viewPhotos = jasmine.createSpy('viewPhotos').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [PreparationDetailViewComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: HEADING_OFFSET, useFactory: () => headingOffset },
        {
          provide: BrewUsageStore,
          useValue: {
            byPreparation: () =>
              new Map(
                brews.length === 0
                  ? []
                  : [
                      [
                        'v60',
                        {
                          brews: brews.length,
                          grindWeight,
                          quantity,
                          beans: new Set(['kenia', 'brazil']),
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
          useValue: {
            entries: signal([
              { config: { uuid: 'kenia' }, name: 'Kenia Kiambu AA' },
            ]),
          },
        },
        {
          provide: MillStore,
          useValue: {
            entries: signal([
              {
                config: { uuid: 'clicks' },
                name: 'Hand grinder',
                grind_scale: { kind: 'clicks', step: 1, min: 0, max: 40 },
              },
            ]),
          },
        },
        {
          provide: SettingsStore,
          useValue: { settings: signal(settings) },
        },
        { provide: UIBrewHelper, useValue: { detailBrew } },
        { provide: UIImage, useValue: { viewPhotos } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  afterEach(() => jasmine.clock().uninstall());

  async function render(
    preparation: ReturnType<typeof v60>,
    inputs: { power?: MachinePower; titleId?: string } = {},
  ): Promise<ComponentFixture<PreparationDetailViewComponent>> {
    const fixture = TestBed.createComponent(PreparationDetailViewComponent);
    fixture.componentRef.setInput('preparation', preparation);
    if (inputs.power) {
      fixture.componentRef.setInput('power', inputs.power);
    }
    if (inputs.titleId) {
      fixture.componentRef.setInput('titleId', inputs.titleId);
    }
    await fixture.whenStable();
    return fixture;
  }

  const text = (element: Element | null) =>
    element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const all = (root: HTMLElement, selector: string) =>
    [...root.querySelectorAll(selector)].map(text);
  /** The text of an element without what only a screen reader hears. */
  const seen = (element: Element | null) => {
    const copy = element?.cloneNode(true) as Element | undefined;
    copy?.querySelectorAll('.visually-hidden').forEach((part) => part.remove());
    return text(copy ?? null);
  };
  const group = (root: HTMLElement, name: string) =>
    root.querySelector<HTMLElement>(`[data-group="${name}"]`);
  /** The values of the head, each with its label. */
  const values = (root: HTMLElement) =>
    [...root.querySelectorAll('app-value-row .pair')].map(
      (pair) =>
        `${text(pair.querySelector('.label'))}: ${text(pair.querySelector('.value'))}`,
    );
  const lines = (root: HTMLElement) =>
    [...root.querySelectorAll('app-detail-head .lines')].map(seen);

  it('heads the page with the name, the type, the last use and what the brews add up to', async () => {
    const root = (await render(v60())).nativeElement as HTMLElement;

    // The bar of the page names the kind as the level-1 heading.
    expect(root.querySelector('h1')).toBeNull();
    expect(text(root.querySelector('app-detail-head h2'))).toBe('V60 02');
    expect(
      root.querySelector('app-detail-head h2')?.hasAttribute('id'),
    ).toBeFalse();
    expect(lines(root)).toEqual(['Type: V60 · Pourover', 'last today 7:10']);
    expect(text(root.querySelector('app-detail-head .lines'))).toBe(
      'Type: V60 ·, Pourover',
    );
    expect(values(root)).toEqual(['brews: 2', 'beans: 2', 'ground: 6.2 kg']);
    expect(seen(root.querySelector('.used'))).toBe('41.2 l drunk');
    expect(text(root.querySelector('.used .visually-hidden'))).toBe(
      '41.2 litres drunk',
    );
    expect(seen(root.querySelector('.mean'))).toBe('3.8Mean');
    expect(text(root.querySelector('.mean .visually-hidden'))).toBe(
      'mean rating 3.8 of 5 stars',
    );
  });

  it('writes the last use in an app language with a region (zh_TW)', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('zh_TW', en);
    translate.use('zh_TW');

    const root = (await render(v60())).nativeElement as HTMLElement;

    expect(lines(root)[1]).toBe('last today 7:10');
    expect(values(root)).toEqual(['brews: 2', 'beans: 2', 'ground: 6.2 kg']);
  });

  it('names one brew and one bean in the singular, and nothing below 50 g', async () => {
    brews = [brew('b1', TODAY, { rating: 0 })];
    quantity = 40;
    grindWeight = 15;
    const root = (await render(v60())).nativeElement as HTMLElement;

    expect(values(root)).toEqual(['brew: 1', 'beans: 2']);
    expect(root.querySelector('.used')).toBeNull();
    expect(root.querySelector('.mean')).toBeNull();
  });

  it('shows the mean as points on a scale that is none of five stars', async () => {
    settings.brew_rating = 10;
    const root = (await render(v60())).nativeElement as HTMLElement;

    expect(root.querySelector('.mean .stars')).toBeNull();
    expect(seen(root.querySelector('.mean'))).toContain('3.8/10');
    expect(text(root.querySelector('.mean .visually-hidden'))).toBe(
      'mean rating 3.8 of 10',
    );
  });

  it('says the rating of the last success as points on such a scale', async () => {
    settings.brew_rating = 10;
    brews = [brew('b1', TODAY, { rating: 9 })];
    const root = (await render(v60())).nativeElement as HTMLElement;

    expect(text(group(root, 'success').querySelector('button.open'))).toMatch(
      /Grind size 24, rated 9 of 10$/,
    );
  });

  it('names a type of a newer app as an own method', async () => {
    const root = (
      await render(v60({ type: 'NEW_DRIPPER' as PREPARATION_TYPES }))
    ).nativeElement as HTMLElement;

    expect(lines(root)[0]).toBe('Type: Own preparation · Pourover');
  });

  it('shows the drawing of the type in the head, the picture of a machine in its place', async () => {
    let root = (await render(v60())).nativeElement as HTMLElement;
    expect(
      root.querySelector('app-detail-head ion-icon')?.getAttribute('name'),
    ).toBe('beanconqueror-preparation-v60');
    expect(root.querySelector('app-detail-head img')).toBeNull();
    expect(root.querySelector('app-detail-head button')).toBeNull();

    root = (await render(v60({ type: PREPARATION_TYPES.XENIA })))
      .nativeElement as HTMLElement;
    expect(root.querySelector('app-detail-head img')?.getAttribute('src')).toBe(
      'assets/custom-ion-icons/beanconqueror-preparation-xenia.svg',
    );
  });

  it('shows the first photo in place of the drawing and opens the photo viewer', async () => {
    const root = (await render(v60({ attachments: ['a.jpg', 'b.jpg'] })))
      .nativeElement as HTMLElement;
    const photo = root.querySelector<HTMLButtonElement>(
      'app-detail-head button.photo',
    );

    expect(photo?.getAttribute('aria-label')).toBe(
      'Photo 1 of 2 of the preparation V60 02, show full screen',
    );
    expect(photo?.querySelector('.count')?.getAttribute('data-text')).toBe(
      '1 / 2',
    );
    photo?.click();
    expect(viewPhotos).toHaveBeenCalledTimes(1);
    expect(viewPhotos.calls.mostRecent().args[0].config.uuid).toBe('v60');
  });

  it('opens the photos by a word at large text, where the picture has gone', async () => {
    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    try {
      const root = (await render(v60({ attachments: ['a.jpg'] })))
        .nativeElement as HTMLElement;
      const word = root.querySelector<HTMLButtonElement>('button.photos');
      expect(text(word)).toBe('Photos');
      expect(word?.getAttribute('aria-label')).toBe(
        'Photos of the preparation V60 02, show full screen',
      );
      word?.click();
      expect(viewPhotos).toHaveBeenCalledTimes(1);
    } finally {
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
  });

  /** The last success as its three places, each with what is below it. */
  const recipe = (root: HTMLElement) =>
    [...group(root, 'success').querySelectorAll('.bq-card-value')].map(
      (cell) =>
        `${seen(cell.querySelector('dd'))} | ${text(cell.querySelector('dt'))}`,
    );

  it('shows the last success as a card that opens its brew', async () => {
    const root = (await render(v60())).nativeElement as HTMLElement;
    const card = group(root, 'success');

    expect(text(card.querySelector('.name'))).toBe('Kenia Kiambu AA');
    expect(text(card.querySelector('.when'))).toBe('Yesterday 7:10 · V60 02');
    expect(seen(card.querySelector('app-card-rating'))).toBe('4.5');
    expect(recipe(root)).toEqual([
      '15 → 250 g | 1 : 16.7',
      '2:45 min | Brew time',
      '24 | Grind size',
    ]);
    const open = card.querySelector<HTMLButtonElement>('button.open');
    expect(text(open)).toBe(
      'Kenia Kiambu AA, Yesterday 7:10, V60 02, 15 g of coffee with 250 g of water, ratio 1 to 16.7, Brew time 2 minutes 45 seconds, Grind size 24, 4.5 of 5 stars',
    );

    open.click();
    expect(detailBrew).toHaveBeenCalledTimes(1);
    expect(
      (detailBrew.calls.first().args[0] as { config: { uuid: string } }).config
        .uuid,
    ).toBe('b1');
  });

  it('takes the beverage of an espresso, and the clicks of its grinder', async () => {
    brews = [
      brew('b1', TODAY, {
        rating: 5,
        grind_weight: 18,
        brew_quantity: 0,
        brew_beverage_quantity: 36.4,
        brew_time: 28,
        grind_size: '14',
        mill: 'clicks',
      }),
    ];
    const root = (
      await render(v60({ style_type: PREPARATION_STYLE_TYPE.ESPRESSO }))
    ).nativeElement as HTMLElement;

    expect(recipe(root)).toEqual([
      '18 → 36.4 g | 1 : 2.02',
      '0:28 min | Brew time',
      '14 clicks | Grind size',
    ]);
    expect(text(group(root, 'success').querySelector('button.open'))).toContain(
      '18 g of coffee to 36.4 g of beverage, ratio 1 to 2.02',
    );
  });

  it('keeps the place of a value the last success does not have', async () => {
    brews = [
      brew('b1', TODAY, {
        rating: 5,
        bean: 'gone',
        brew_quantity: null,
        brew_time: '165',
        grind_size: null,
      }),
    ];
    const root = (await render(v60())).nativeElement as HTMLElement;

    expect(recipe(root)).toEqual(['15 g | Dose', '2:45 min | Brew time']);
    expect(
      [
        ...group(root, 'success').querySelectorAll<HTMLElement>(
          '.bq-card-value',
        ),
      ].map((cell) => cell.style.gridColumn),
    ).toEqual(['1', '2']);
    expect(text(group(root, 'success').querySelector('button.open'))).toBe(
      'Today 7:10, V60 02, Dose 15 g, Brew time 2 minutes 45 seconds, 5 of 5 stars',
    );
  });

  it('lists the current accessories with their brews and a bar, the note and the fields', async () => {
    const fixture = await render(v60());
    const root = fixture.nativeElement as HTMLElement;
    const manage = jasmine.createSpy('manage');
    const fields = jasmine.createSpy('fields');
    fixture.componentInstance.manageTools.subscribe(manage);
    fixture.componentInstance.fields.subscribe(fields);

    expect(all(root, 'app-brew-shares li')).toEqual(['Paper 02, 2 brews']);
    expect(text(root.querySelector('p.note'))).toBe(
      'Rinse the paper. Stir twice.',
    );
    expect(text(root.querySelector('.fields .hint'))).toBe('as the template');
    expect(all(root, '.detail h2')).toEqual([
      'Last success',
      'Accessories',
      'Note',
    ]);

    const key = root.querySelector<HTMLButtonElement>('button.manage');
    expect(text(key)).toBe('Manage');
    expect(key.getAttribute('aria-label')).toBe('Manage accessories');
    key.click();
    root.querySelector<HTMLElement>('.fields').click();
    expect(manage).toHaveBeenCalledTimes(1);
    expect(fields).toHaveBeenCalledTimes(1);
  });

  it('measures the bars of the accessories by the most used one, and leaves one never used empty', async () => {
    const tool = (uuid: string) => ({
      name: uuid,
      archived: false,
      config: { uuid, unix_timestamp: 1 },
    });
    brews = [1, 2, 3, 4].map((at) =>
      brew(`b${at}`, TODAY + at, {
        method_of_preparation_tools: at === 1 ? ['paper', 'metal'] : ['paper'],
      }),
    );
    const root = (
      await render(v60({ tools: ['metal', 'paper', 'new'].map(tool) }))
    ).nativeElement as HTMLElement;
    const shares = () =>
      [
        ...root.querySelectorAll<HTMLElement>('app-brew-shares app-rest-bar'),
      ].map((bar) => bar.style.getPropertyValue('--bq-rest'));

    expect(all(root, 'app-brew-shares li')).toEqual([
      'metal, 1 brew',
      'paper, 4 brews',
      'new, 0 brews',
    ]);
    expect(shares()).toEqual(['0.25', '1', '0']);
    expect(
      [...root.querySelectorAll('app-brew-shares app-rest-bar')].every(
        (bar) => bar.getAttribute('aria-hidden') === 'true',
      ),
    ).toBeTrue();
  });

  // As "Fields and hints" below the presets of a new method.
  it('counts the own fields and the preset ones', async () => {
    const method = v60({ use_custom_parameters: true });
    const fixture = await render(method);
    const root = fixture.nativeElement as HTMLElement;
    const inForm = Object.entries(method.manage_parameters).filter(
      ([key, on]) => on && key !== 'set_last_coffee_brew',
    ).length;

    expect(text(root.querySelector('.fields .hint'))).toBe(
      `${inForm} fields · none preset`,
    );
  });

  // The template starts it for all methods, by what the template takes over.
  it('counts what a new brew takes over by the template, with its own switch off', async () => {
    settings.manage_parameters.set_last_coffee_brew = true;
    for (const key of BREW_ORDER_FIELDS) {
      Object.assign(settings.default_last_coffee_parameters, {
        [key]: key === 'grind_size',
      });
    }

    const root = (await render(v60({ use_custom_parameters: true })))
      .nativeElement as HTMLElement;

    expect(text(root.querySelector('.fields .hint'))).toMatch(
      /^\d+ fields · 1 preset$/,
    );
  });

  it('leaves out what a method does not have', async () => {
    brews = [];
    const root = (
      await render(v60({ note: ' ', tools: [], use_custom_parameters: true }), {
        titleId: 'pane-title',
      })
    ).nativeElement as HTMLElement;

    expect(root.querySelector('h1')).toBeNull();
    expect(root.querySelector('app-detail-head h2')?.id).toBe('pane-title');
    expect(lines(root)).toEqual(['Type: V60 · Pourover', '0 brews']);
    expect(values(root)).toEqual([]);
    expect(root.querySelector('.used')).toBeNull();
    expect(group(root, 'success')).toBeNull();
    expect(root.querySelector('p.note')).toBeNull();
    expect(root.querySelector('app-brew-shares li')).toBeNull();
    expect(text(root.querySelector('.fields .hint'))).toMatch(
      /^\d+ fields · none preset$/,
    );
  });

  it('shows the machine with its state, and offers to switch it on in standby', async () => {
    const sanremo = v60({
      connectedPreparationDevice: {
        type: PreparationDeviceType.SANREMO_YOU,
        url: 'http://sanremo',
        customParams: {},
      } as IPreparation['connectedPreparationDevice'],
    });
    const fixture = await render(sanremo, { power: 'off' });
    const root = fixture.nativeElement as HTMLElement;
    const switchOn = jasmine.createSpy('switchOn');
    const settings = jasmine.createSpy('settings');
    fixture.componentInstance.switchOn.subscribe(switchOn);
    fixture.componentInstance.machineSettings.subscribe(settings);

    expect(text(root.querySelector('.device .words'))).toBe(
      'Sanremo YOU, standby',
    );
    expect(root.querySelector('.device .lamp')?.classList).not.toContain('on');
    const button = root.querySelector<HTMLElement>('.switch-on');
    expect(text(button)).toBe('Power on');
    expect(button.getAttribute('aria-label')).toBe('Power on, Sanremo YOU');
    // Nothing is sent before somebody asks for it.
    expect(switchOn).not.toHaveBeenCalled();
    document.body.append(root);
    button.focus();
    button.click();
    // The button goes; the focus waits at the machine.
    expect(document.activeElement).toBe(root.querySelector('.device'));
    root.remove();
    root.querySelector<HTMLElement>('ion-item.settings').click();
    expect(switchOn).toHaveBeenCalledTimes(1);
    expect(settings).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('power', 'on');
    await fixture.whenStable();
    expect(root.querySelector('.switch-on')).toBeNull();
    expect(text(root.querySelector('.device .words'))).toBe('Sanremo YOU, on');
    expect(root.querySelector('.device .lamp')?.classList).toContain('on');

    fixture.componentRef.setInput('power', 'offline');
    await fixture.whenStable();
    expect(root.querySelector('.switch-on')).toBeNull();
    expect(text(root.querySelector('.device .words'))).toBe(
      'Sanremo YOU, not reachable',
    );
  });

  it('does not offer to switch on the machine of an archived method', async () => {
    const root = (
      await render(
        v60({
          finished: true,
          connectedPreparationDevice: {
            type: PreparationDeviceType.SANREMO_YOU,
            url: 'http://sanremo',
            customParams: {},
          } as IPreparation['connectedPreparationDevice'],
        }),
        { power: 'off' },
      )
    ).nativeElement as HTMLElement;

    expect(text(root.querySelector('.device .words'))).toBe(
      'Sanremo YOU, standby',
    );
    expect(root.querySelector('.switch-on')).toBeNull();
  });

  it('offers to connect a machine to an espresso method that has none', async () => {
    const fixture = await render(
      v60({
        type: PREPARATION_TYPES.PORTAFILTER,
        style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
      }),
    );
    const root = fixture.nativeElement as HTMLElement;
    const settings = jasmine.createSpy('settings');
    fixture.componentInstance.machineSettings.subscribe(settings);

    const connect = root.querySelector<HTMLElement>(
      '#preparation-detail-connect',
    );
    expect(text(connect.querySelector('.name'))).toBe('Connect machine');
    expect(text(connect.querySelector('.hint'))).toBe(
      'Sanremo, Move 2, Meticulous, Xenia …',
    );
    connect.click();
    expect(settings).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.device')).toBeNull();
  });

  it('names the way of a machine without a state', async () => {
    const move2 = v60({
      connectedPreparationDevice: {
        type: PreparationDeviceType.MOVE2,
        url: '',
        customParams: {},
      } as IPreparation['connectedPreparationDevice'],
    });
    const root = (await render(move2)).nativeElement as HTMLElement;

    expect(text(root.querySelector('.device .words'))).toBe(
      'Profitec Move 2, Bluetooth',
    );
    expect(root.querySelector('.device .lamp')).toBeNull();
    expect(root.querySelector('.switch-on')).toBeNull();
  });

  it('puts its groups a level down where it stands below another title', async () => {
    headingOffset = 1;
    const root = (await render(v60(), { titleId: 'pane-title' }))
      .nativeElement as HTMLElement;

    expect(all(root, 'h2')).toEqual(['V60 02']);
    expect(all(root, '.detail h3')).toEqual([
      'Last success',
      'Accessories',
      'Note',
    ]);
  });
});
