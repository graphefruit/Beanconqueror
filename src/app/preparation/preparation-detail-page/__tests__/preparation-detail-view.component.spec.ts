import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import en from '../../../../assets/i18n/en.json';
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
import { storedPreparation } from '../../../../stores/preparations/__tests__/preparation-fixtures';
import { MachinePower } from '../../../../stores/preparations/preparation-device-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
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
  let settings: Settings;
  let detailBrew: jasmine.Spy;
  let viewPhotos: jasmine.Spy;

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(NOW.toDate());
    settings = new Settings();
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
                          grindWeight: 6200,
                          quantity: 0,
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

  it('heads the page with the name below the bar, the type and the line of use', async () => {
    const root = (await render(v60())).nativeElement as HTMLElement;

    // The bar of the page names the kind as the level-1 heading.
    expect(root.querySelector('h1')).toBeNull();
    expect(text(root.querySelector('h2.title'))).toBe('V60 02');
    expect(root.querySelector('h2.title')?.hasAttribute('id')).toBeFalse();
    expect(text(root.querySelector('.type [aria-hidden]'))).toBe(
      'Type: V60 · Pourover',
    );
    expect(text(root.querySelector('.type .visually-hidden'))).toBe(
      'Type: V60, Pourover',
    );
    expect(all(root, '.use .part')).toEqual([
      '2 brews',
      '· last today 7:10',
      '· 2 beans',
      '· 6.2 kg',
      '· Mean 3.8',
    ]);
    root.style.setProperty('--bq-brass', 'rgb(1, 2, 3)');
    expect(getComputedStyle(root.querySelector('.use .star')).color).toBe(
      'rgb(1, 2, 3)',
    );
    expect(text(root.querySelector('.use .visually-hidden'))).toBe(
      '2 brews, last today 7:10, 2 beans, 6.2 kg, mean rating 3.8 of 5 stars',
    );
  });

  it('writes the line of use in an app language with a region (zh_TW)', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('zh_TW', en);
    translate.use('zh_TW');

    const root = (await render(v60())).nativeElement as HTMLElement;

    expect(all(root, '.use .part')).toEqual([
      '2 brews',
      '· last today 7:10',
      '· 2 beans',
      '· 6.2 kg',
      '· Mean 3.8',
    ]);
  });

  it('breaks a part wider than the line between its words', async () => {
    brews = [brew('b1', NOW.clone().subtract(300, 'days').unix(), {})];
    const root = (await render(v60())).nativeElement as HTMLElement;
    document.body.append(root);
    root.style.setProperty('--bq-type-caption', '28px');

    const part = root.querySelectorAll<HTMLElement>('.use .part')[1];
    expect(text(part)).toMatch(/^· last \d\d\.\d\d\.\d{4} \d+:\d\d$/);
    root.style.setProperty('--bq-gutter', '0px');
    root.style.width = '180px';
    expect(part.scrollWidth).toBeLessThanOrEqual(180);
    expect(part.getBoundingClientRect().right).toBeLessThanOrEqual(
      root.getBoundingClientRect().right,
    );
    root.remove();
  });

  it('names a type of a newer app as an own method', async () => {
    const root = (
      await render(v60({ type: 'NEW_DRIPPER' as PREPARATION_TYPES }))
    ).nativeElement as HTMLElement;

    expect(text(root.querySelector('.type [aria-hidden]'))).toBe(
      'Type: Own preparation · Pourover',
    );
  });

  it('shows the drawing of the type in the head, the photo of a machine in its place', async () => {
    let root = (await render(v60())).nativeElement as HTMLElement;
    expect(root.querySelector('.illu ion-icon')?.getAttribute('name')).toBe(
      'beanconqueror-preparation-v60',
    );
    expect(root.querySelector('.illu img')).toBeNull();

    root = (await render(v60({ type: PREPARATION_TYPES.XENIA })))
      .nativeElement as HTMLElement;
    expect(root.querySelector('.illu ion-icon')).toBeNull();
    expect(root.querySelector('.illu img')?.getAttribute('src')).toBe(
      'assets/custom-ion-icons/beanconqueror-preparation-xenia.svg',
    );
    // The small card of the last success keeps the drawing.
    expect(root.querySelector('.success .sil')?.getAttribute('name')).toBe(
      'beanconqueror-preparation-portafilter',
    );
  });

  it('shows no photo area without a photo', async () => {
    const root = (await render(v60())).nativeElement as HTMLElement;

    expect(root.querySelector('.photo')).toBeNull();
  });

  it('shows the first photo over the title and opens the photo viewer', async () => {
    const root = (await render(v60({ attachments: ['a.jpg', 'b.jpg'] })))
      .nativeElement as HTMLElement;
    const photo = root.querySelector<HTMLButtonElement>('button.photo');

    expect(photo?.getAttribute('aria-label')).toBe(
      'Photo 1 of 2 of the preparation V60 02, show full screen',
    );
    expect(text(photo?.querySelector('.count') ?? null)).toBe('1 / 2');
    expect(
      photo?.compareDocumentPosition(root.querySelector('h2.title') as Node),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    photo?.click();
    expect(viewPhotos).toHaveBeenCalledTimes(1);
    expect(viewPhotos.calls.mostRecent().args[0].config.uuid).toBe('v60');
  });

  it('shows the last success as a small card that opens its brew', async () => {
    const root = (await render(v60())).nativeElement as HTMLElement;
    const card = root.querySelector<HTMLElement>('.success');

    expect(text(card.querySelector('.success-bean'))).toBe('Kenia Kiambu AA');
    expect(text(card.querySelector('.success-when'))).toBe(
      'Yesterday 7:10 · V60 02',
    );
    expect(all(card, 'app-value-row .value')).toEqual([
      '15 g · 250 g',
      '1:16.7',
      '2:45 min',
      '24',
      '★ 4.5',
    ]);
    const open = card.querySelector<HTMLButtonElement>('button.success-open');
    expect(text(open)).toBe(
      'Kenia Kiambu AA, Yesterday 7:10, V60 02, Dose and water 15 g, 250 g, Ratio 1:16.7, Brew time 2:45 min, Grind size 24, 4.5 of 5 stars',
    );

    open.click();
    expect(detailBrew).toHaveBeenCalledTimes(1);
    expect(
      (detailBrew.calls.first().args[0] as { config: { uuid: string } }).config
        .uuid,
    ).toBe('b1');
  });

  it('lists the current accessories with their brews, the note and the fields', async () => {
    const fixture = await render(v60());
    const root = fixture.nativeElement as HTMLElement;
    const manage = jasmine.createSpy('manage');
    const fields = jasmine.createSpy('fields');
    fixture.componentInstance.manageTools.subscribe(manage);
    fixture.componentInstance.fields.subscribe(fields);

    expect(all(root, 'li.tool')).toEqual(['Paper 02, 2 brews']);
    expect(text(root.querySelector('.note'))).toBe(
      'Rinse the paper. Stir twice.',
    );
    expect(text(root.querySelector('.navrow .sub'))).toBe('as the template');
    expect(all(root, 'h2.bq-section-title, .bq-section-title h2')).toEqual([
      'Last success',
      'Accessories',
      'Note',
      'Fields and hints',
    ]);

    root.querySelector<HTMLElement>('.section-with-action ion-button').click();
    root.querySelector<HTMLButtonElement>('button.navrow').click();
    expect(manage).toHaveBeenCalledTimes(1);
    expect(fields).toHaveBeenCalledTimes(1);
  });

  // As "Fields and hints" below the presets of a new method.
  it('counts the own fields and the preset ones', async () => {
    const method = v60({ use_custom_parameters: true });
    const fixture = await render(method);
    const root = fixture.nativeElement as HTMLElement;
    const inForm = Object.entries(method.manage_parameters).filter(
      ([key, on]) => on && key !== 'set_last_coffee_brew',
    ).length;

    expect(text(root.querySelector('.navrow .sub'))).toBe(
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

    expect(text(root.querySelector('.navrow .sub'))).toMatch(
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
    expect(root.querySelector('h2.title')?.id).toBe('pane-title');
    expect(all(root, '.use .part')).toEqual(['0 brews']);
    expect(root.querySelector('.success')).toBeNull();
    expect(root.querySelector('.note')).toBeNull();
    expect(root.querySelector('li.tool')).toBeNull();
    expect(text(root.querySelector('.navrow .sub'))).toMatch(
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

    expect(text(root.querySelector('.device .visually-hidden'))).toBe(
      'Sanremo YOU, Machine, standby',
    );
    const button = root.querySelector<HTMLElement>('.switch-on');
    // Ionic moves the name to the button in its shadow root.
    expect(
      button.shadowRoot?.querySelector('button')?.getAttribute('aria-label') ??
        button.getAttribute('aria-label'),
    ).toBe('Power on, Sanremo YOU');
    button.click();
    root.querySelectorAll<HTMLButtonElement>('button.navrow')[0].click();
    expect(switchOn).toHaveBeenCalledTimes(1);
    expect(settings).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('power', 'on');
    await fixture.whenStable();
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

    const connect = root.querySelector<HTMLButtonElement>(
      '#preparation-detail-connect',
    );
    expect(text(connect.querySelector('.label'))).toBe('Connect machine');
    expect(text(connect.querySelector('.sub'))).toBe(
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

    expect(text(root.querySelector('.device .sub'))).toBe(
      'Machine · Bluetooth',
    );
  });

  it('sets the name 22/600 and the numbers in the digits font', async () => {
    const root = (await render(v60(), { titleId: 'pane-title' }))
      .nativeElement as HTMLElement;
    root.style.setProperty('--bq-type-detail-name', '22px');
    root.style.setProperty('--bq-font-family-digits', 'Digits');

    const name = getComputedStyle(root.querySelector('h2.title'));
    expect(name.fontSize).toBe('22px');
    expect(name.fontWeight).toBe('600');
    for (const number of ['.use b', 'li.tool .value', 'app-value-row .value']) {
      expect(getComputedStyle(root.querySelector(number)).fontFamily)
        .withContext(number)
        .toBe('Digits');
    }
  });
});
