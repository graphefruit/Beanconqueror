import {
  computed,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import en from '../../../../assets/i18n/en.json';
import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import { ThumbComponent } from '../../../../components/ui/thumb/thumb.component';
import { BEAN_ACTION } from '../../../../enums/beans/beanAction';
import { IBean } from '../../../../interfaces/bean/iBean';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../../services/uiBeanHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UIImage } from '../../../../services/uiImage';
import {
  BeanUsage,
  BeanUsageStore,
} from '../../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { RoastingMachineStore } from '../../../../stores/roasting-machines/roasting-machine.store';
import { roastIndex } from '../../../../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../../../../stores/roasts/roast-index.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BeanMenu } from '../../bean-menu';
import { BeansDetailComponent } from '../beans-detail.component';

const NOW = Date.parse('2026-03-01T08:00:00.000Z');
const DAY = 86_400_000;

/** Text as a reader gets it: whitespace collapsed. */
function readable(element: Element | null): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * The bean details: the head as the card of the bean with the rest of its
 * bag, the values in topical groups, each where the bean has it, a
 * blend by variety, the roast log of a bean roasted by the user, and the
 * actions of bar, sheet and footer.
 */
describe('BeansDetailComponent', () => {
  let settings: Settings;
  const storedSettings = signal(new Settings());
  const stored = signal(new Map<string, DeepReadonly<IBean>>());
  const usage = signal(new Map<string, BeanUsage>());
  const roastsIndex = computed(() => roastIndex([...stored().values()]));
  let menu: jasmine.SpyObj<BeanMenu>;

  let locale: string;
  beforeAll(() => (locale = moment.locale()));
  afterAll(() => moment.locale(locale));

  beforeEach(() => {
    moment.locale('en');
    stored.set(new Map());
    usage.set(new Map());
    settings = new Settings();
    // The fields of an installation from before roast degree and type were on.
    Object.assign(settings.bean_manage_parameters, {
      roast: false,
      roast_range: false,
      url: true,
      bean_information: false,
    });
    settings.freeze_coffee_beans = true;
    settings.date_format = 'DD.MM.YYYY';
    for (const key of Object.keys(settings.bean_manage_parameters)) {
      (settings.bean_manage_parameters as unknown as Record<string, boolean>)[
        key
      ] = true;
    }
    storedSettings.set(settings);
    menu = jasmine.createSpyObj<BeanMenu>('BeanMenu', {
      pick: Promise.resolve(undefined),
      run: Promise.resolve(),
    });

    TestBed.configureTestingModule({
      imports: [BeansDetailComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        {
          provide: ModalController,
          useValue: jasmine.createSpyObj<ModalController>('ModalController', {
            dismiss: Promise.resolve(true),
          }),
        },
        {
          provide: UIHelper,
          useValue: jasmine.createSpyObj<UIHelper>('UIHelper', [
            'openExternalWebpage',
          ]),
        },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: UIBeanHelper,
          useValue: jasmine.createSpyObj<UIBeanHelper>('UIBeanHelper', {
            editBean: Promise.resolve(),
          }),
        },
        {
          provide: RoastingMachineStore,
          useValue: {
            entries: signal([
              { config: { uuid: 'machine' }, name: 'Aillio Bullet' },
            ]),
          },
        },
        { provide: BeanMenu, useValue: menu },
        { provide: UIImage, useValue: { viewPhotos: () => Promise.resolve() } },
        { provide: RoastIndexStore, useValue: { index: roastsIndex } },
        { provide: AppClock, useValue: { today: signal(NOW) } },
        {
          provide: BeanStore,
          useValue: {
            entries: computed(() => [...stored().values()]),
            byUuid: stored,
          },
        },
        { provide: SettingsStore, useValue: { settings: storedSettings } },
        { provide: BeanUsageStore, useValue: { usage } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function open(
    bean: IBean,
  ): Promise<ComponentFixture<BeansDetailComponent>> {
    const fixture = TestBed.createComponent(BeansDetailComponent);
    fixture.componentRef.setInput('bean', bean);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture;
  }

  /** Kiambu AA: a single origin with a value in most fields. */
  function kiambu(): IBean {
    const bean = new Bean();
    Object.assign(bean, {
      name: 'Kiambu AA',
      roaster: 'The Barn',
      roastingDate: new Date(NOW - 26 * DAY).toISOString(),
      bestDate: new Date(NOW - 10 * DAY).toISOString(),
      buyDate: new Date(NOW - 20 * DAY).toISOString(),
      bean_roasting_type: 'FILTER',
      roast: 'CITY_ROAST',
      roast_range: 2,
      beanMix: 'SINGLE_ORIGIN',
      weight: 250,
      cost: 18.9,
      rating: 4.5,
      favourite: true,
      aromatics: 'Blackcurrant',
      url: 'https://example.com',
      note: 'Juicy',
      bean_information: [
        { country: 'Kenya', region: 'Kiambu', variety: 'SL28', percentage: 0 },
      ],
    });
    bean.config.uuid = 'kiambu';
    return JSON.parse(JSON.stringify(bean)) as IBean;
  }

  /** Gamma Blend of the E2E data set: a blend of three varieties. */
  function blend(): IBean {
    const bean = new Bean();
    Object.assign(bean, {
      name: 'Gamma Blend',
      roaster: 'Rösterei Süd',
      beanMix: 'BLEND',
      weight: 1000,
      cost: 30,
      rating: 5,
      bean_information: [
        ['Ethiopia', 50],
        ['Brazil', 30],
        ['Colombia', 20],
      ].map(([country, percentage]) => ({ country, percentage })),
    });
    bean.config.uuid = 'blend';
    return JSON.parse(JSON.stringify(bean)) as IBean;
  }

  function headings(element: HTMLElement): string[] {
    return [...element.querySelectorAll('app-detail-group h3')].map(readable);
  }

  /** Label and value of each cell of a group. */
  function cells(element: HTMLElement, group: string): string[][] {
    return [
      ...element.querySelectorAll(
        `app-detail-group[data-group="${group}"] .bq-card-value`,
      ),
    ].map((cell) => [
      readable(cell.querySelector('dt')),
      readable(cell.querySelector('dd')),
    ]);
  }

  /** The keys at the foot, from the start. */
  function foot(element: HTMLElement): string[] {
    return [...element.querySelectorAll('ion-footer ion-button')].map(readable);
  }

  const frozenOn = new Date(NOW - 100 * DAY).toISOString();

  it('offers at the foot what the state of the bean allows', async () => {
    const cases: [string, Partial<IBean>, string[]][] = [
      ['in stock', {}, ['Buy again', 'Brew']],
      [
        'thawed',
        { frozenDate: frozenOn, unfrozenDate: new Date(NOW).toISOString() },
        ['Buy again', 'Brew'],
      ],
      ['frozen', { frozenDate: frozenOn }, ['Brew', en.BEAN_ACTION_THAW]],
      ['archived', { finished: true }, [en.BEANS_UNARCHIVE]],
      [
        'roasted by the user',
        {
          bean_roast_information: {
            bean_uuid: 'green',
          } as IBean['bean_roast_information'],
        },
        ['Buy again', 'Brew'],
      ],
    ];
    for (const [state, fields, keys] of cases) {
      const fixture = await open({ ...kiambu(), ...fields });
      expect(foot(fixture.nativeElement as HTMLElement))
        .withContext(state)
        .toEqual(keys);
    }
    const fixture = await open(kiambu());
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('ion-footer .beside')
      .click();
    expect(menu.run.calls.mostRecent().args[1]).toBe(BEAN_ACTION.REPEAT);
  });

  it('shows what is stored of freezing also with freezing switched off, and brews', async () => {
    storedSettings.set(
      Object.assign(new Settings(), settings, { freeze_coffee_beans: false }),
    );
    const fixture = await open({
      ...kiambu(),
      roastingDate: new Date(NOW - 110 * DAY).toISOString(),
      frozenDate: frozenOn,
      frozenId: 'TA1',
      frozenNote: 'Upper drawer',
    });
    const element = fixture.nativeElement as HTMLElement;

    expect(readable(element.querySelector('app-detail-head p.lines'))).toBe(
      'Frozen ·, The Barn ·, Filter',
    );
    expect(cells(element, 'freshness').slice(3)).toEqual([
      ['Frozen date', '21.11.2025'],
      ['Frozen id', 'TA1'],
      ['Frozen notes', 'Upper drawer'],
    ]);
    expect(foot(element)).toEqual(['Brew']);
  });

  it('says since when a bean is frozen beside its rest, not how many brews are left', async () => {
    usage.set(
      new Map([['kiambu', { brews: 2, grams: 37, lastBrewAt: undefined }]]),
    );
    const fixture = await open({ ...kiambu(), frozenDate: frozenOn });
    const head = (fixture.nativeElement as HTMLElement).querySelector(
      'app-detail-head',
    );

    expect(readable(head.querySelector('app-bean-rest .side'))).toBe(
      'frozen since Nov 21, 2025',
    );
    const said = [...head.querySelectorAll('.rest p')].map(readable);
    expect(said[0]).toBe('Remaining 213 of 250 grams');
    expect(said[1]).toMatch(/^Frozen since .*November.*\.$/);
  });

  it('gives a kilogram price only to a bag of another weight than that', async () => {
    const cost = async (fields: object) => {
      const fixture = await open({ ...kiambu(), ...fields });
      return cells(fixture.nativeElement as HTMLElement, 'purchase').find(
        ([label]) => label === 'Cost',
      )?.[1];
    };

    expect(await cost({ cost: 16.9 })).toBe('16.90 € (67.60 €/kg)');
    expect(await cost({ cost: '16,90', weight: '250' })).toBe(
      '16.90 € (67.60 €/kg)',
    );
    expect(await cost({ cost: 16.9, weight: 1000 })).toBe('16.90 €');
    expect(await cost({ cost: 16.9, weight: 0 })).toBe('16.90 €');
    expect(await cost({ cost: null })).toBeUndefined();
  });

  it('says at the end of the purchase how the bean came into the app', async () => {
    const source = async (fields: object) => {
      const fixture = await open({ ...kiambu(), ...fields });
      const group = (fixture.nativeElement as HTMLElement).querySelector(
        '[data-group="purchase"]',
      );
      return readable(group?.querySelector('.quiet') ?? null);
    };

    expect(await source({ qr_code: 'qr' })).toBe('Added by QR code');
    expect(await source({ qr_code: 'qr', shared: true })).toBe(
      'Added by QR code ·, Received as a share',
    );
    expect(await source({ qr_code: null, shared: null })).toBe('');
    // Also where nothing else is known of the purchase.
    const nothing = { cost: 0, buyDate: '', weight: 0, url: '' };
    expect(await source({ ...nothing, shared: true })).toBe(
      'Received as a share',
    );
  });

  it('says that a roast date lies ahead', async () => {
    const hint = async (days: number) => {
      const fixture = await open({
        ...kiambu(),
        roastingDate: new Date(NOW + days * DAY).toISOString(),
      });
      return readable(
        (fixture.nativeElement as HTMLElement).querySelector(
          '[data-group="freshness"] .quiet',
        ),
      );
    };

    expect(await hint(2)).toBe('The roast date is in the future.');
    expect(await hint(0)).toBe('');
  });

  it('opens the gallery from the photo in the head, and from its words at large text', async () => {
    const bean = { ...kiambu(), attachments: ['a.jpg', 'b.jpg'] };
    const fixture = await open(bean);
    const head = (fixture.nativeElement as HTMLElement).querySelector(
      'app-detail-head',
    );
    const name = 'View photos, 2 photos of Kiambu AA';

    expect(head.querySelector('.photos')).toBeNull();
    const photo = head.querySelector<HTMLButtonElement>('.photo');
    expect(photo.getAttribute('aria-label')).toBe(name);
    expect(photo.closest('[aria-hidden="true"]')).toBeNull();
    photo.click();
    expect(menu.run.calls.mostRecent().args[1]).toBe(BEAN_ACTION.PHOTO_GALLERY);

    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    try {
      await fixture.whenStable();
      const words = head.querySelector<HTMLButtonElement>('.photos');
      expect(readable(words)).toBe('View photos');
      expect(words.getAttribute('aria-label')).toBe(name);
    } finally {
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
    // Without a photo there is nothing to open.
    const plain = await open(kiambu());
    expect(
      (plain.nativeElement as HTMLElement).querySelector('.photo, .photos'),
    ).toBeNull();
  });

  it('puts a single short value beside the heading of its group', async () => {
    const single = async (fields: object, group: string) => {
      const fixture = await open({ ...kiambu(), ...fields });
      return (fixture.nativeElement as HTMLElement)
        .querySelector(`[data-group="${group}"]`)
        .classList.contains('single');
    };
    const only = {
      roast: 'UNKNOWN',
      beanMix: 'UNKNOWN',
      bean_roasting_type: 'UNKNOWN',
    };

    expect(await single(only, 'roast')).toBeTrue();
    expect(await single({}, 'roast')).toBeFalse();
    // A text over the full width keeps the line below.
    expect(await single({}, 'tasting')).toBeFalse();
    expect(await single({}, 'note')).toBeFalse();
    // A name too long to stand beside it.
    const from = (country: string) => ({
      bean_information: [{ country }] as IBean['bean_information'],
    });
    expect(await single(from('Kenya'), 'origin')).toBeTrue();
    expect(
      await single(from('Democratic Republic of the Congo'), 'origin'),
    ).toBeFalse();
  });

  it('shows the degree of roast with its colour, the scale behind it as a unit', async () => {
    const fixture = await open(kiambu());
    const degree = (fixture.nativeElement as HTMLElement).querySelector(
      '.bq-card-value[data-key="roast_range"] dd',
    );

    expect(degree.querySelector('app-roast-swatch')).not.toBeNull();
    expect(readable(degree.querySelector('.unit'))).toBe('of 5');
  });

  it('shares the bean as a picture from the last row, also without brews', async () => {
    const fixture = await open(kiambu());
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.brews')).toBeNull();
    const share = element.querySelector<HTMLButtonElement>('.share');
    expect(readable(share)).toBe(en.SHARE_CARD.MENU);
    share.click();
    expect(menu.run.calls.mostRecent().args[1]).toBe(BEAN_ACTION.SHARE_IMAGE);
  });

  it('heads the details with the bean and the rest of its bag, and shows its values in groups', async () => {
    usage.set(
      new Map([
        ['kiambu', { brews: 4, grams: 37, lastBrewAt: (NOW - DAY) / 1000 }],
      ]),
    );
    const fixture = await open(kiambu());
    const element = fixture.nativeElement as HTMLElement;

    const head = element.querySelector('app-detail-head');
    expect(readable(head.querySelector('h2'))).toBe('Kiambu AA');
    expect(readable(head.querySelector('p.lines'))).toBe('The Barn ·, Filter');
    expect(readable(head.querySelector('app-card-rating'))).toContain('4.5');
    expect(head.querySelector('.heart').getAttribute('aria-pressed')).toBe(
      'true',
    );
    // The rest of the bag as on its card, said in words.
    expect(readable(head.querySelector('app-bean-rest .text'))).toBe(
      '213 g of 250 g',
    );
    expect(readable(head.querySelector('.rest .visually-hidden'))).toContain(
      '213',
    );
    expect(head.querySelector('app-rest-bar').classList).toContain('large');

    expect(headings(element)).toEqual([
      'Freshness',
      'Roast',
      'Tasting and aromas',
      'Origin',
      'Purchase',
      'Note',
    ]);
    expect(cells(element, 'freshness')).toEqual([
      ['Roast date', '03.02.2026'],
      ['Bean age', '26 days'],
      ['Best date', '19.02.2026'],
    ]);
    expect(cells(element, 'origin')).toEqual([
      ['Country', 'Kenya'],
      ['Region', 'Kiambu'],
      ['Variety', 'SL28'],
    ]);
    expect(cells(element, 'purchase')[0]).toEqual([
      'Cost',
      '18.90 € (75.60 €/kg)',
    ]);
    expect(element.querySelector('.brews').getAttribute('aria-label')).toBe(
      'Brews of this bean, 4, last 28.02.2026',
    );
    expect(foot(element)).toEqual(['Buy again', 'Brew']);
  });

  it('says beside the rest how many brews it is enough for', async () => {
    // 37 g in two brews: 18.5 g each, and 213 g left are enough for 11.
    usage.set(
      new Map([['kiambu', { brews: 2, grams: 37, lastBrewAt: undefined }]]),
    );
    const fixture = await open(kiambu());
    const head = (fixture.nativeElement as HTMLElement).querySelector(
      'app-detail-head',
    );

    expect(readable(head.querySelector('app-bean-rest .side'))).toBe(
      'enough for 11 brews',
    );
    expect(readable(head.querySelector('.rest .visually-hidden'))).toBe(
      'Remaining 213 of 250 grams, enough for 11 brews',
    );
  });

  it('sets numbers as figures, the elevation with its unit', async () => {
    const bean = kiambu();
    Object.assign(bean.bean_information[0], { elevation: '1700' });
    const fixture = await open(bean);
    const element = fixture.nativeElement as HTMLElement;

    const value = (key: string) =>
      element.querySelector(
        `app-detail-group .bq-card-value[data-key="${key}"] dd`,
      );
    for (const key of ['roast_range', 'cost', 'weight', 'elevation']) {
      expect(value(key).classList).withContext(key).toContain('figure');
    }
    expect(readable(value('elevation'))).toBe('1,700 m');
    // A text stays a text.
    expect(value('region').classList).not.toContain('figure');
  });

  it('names its bar by the kind of entry, with Back, Edit and the sheet', async () => {
    const fixture = await open(kiambu());
    const bar = (fixture.nativeElement as HTMLElement).querySelector(
      'app-detail-bar',
    );

    expect(readable(bar.querySelector('h1'))).toBe('Bean');
    expect(
      [...bar.querySelectorAll('ion-button')].map((button) =>
        button.getAttribute('aria-label'),
      ),
    ).toEqual(['Back', 'Edit bean', 'More actions for Kiambu AA']);
  });

  it('shows stored values also with their field switched off, but not rest and rating', async () => {
    Object.assign(settings.bean_manage_parameters, {
      roastingDate: false,
      bestDate: false,
      openDate: false,
      note: false,
      weight: false,
      rating: false,
    });
    storedSettings.set(settings);
    const fixture = await open(kiambu());
    const element = fixture.nativeElement as HTMLElement;

    expect(headings(element)).toContain('Freshness');
    expect(headings(element)).toContain('Note');
    expect(element.querySelector('app-bean-rest')).toBeNull();
    expect(element.querySelector('app-card-rating')).toBeNull();
  });

  it('shows the roaster, photo and varieties of a blend also with their fields switched off', async () => {
    Object.assign(settings.bean_manage_parameters, {
      roaster: false,
      attachments: false,
      country: false,
      percentage: false,
    });
    storedSettings.set(settings);
    const fixture = await open({ ...blend(), attachments: ['photo.jpg'] });
    const element = fixture.nativeElement as HTMLElement;

    expect(readable(element.querySelector('app-detail-head p.lines'))).toBe(
      'Rösterei Süd',
    );
    const thumb = fixture.debugElement.query(By.css('app-thumb'));
    expect((thumb.componentInstance as ThumbComponent).photo()).toBe(
      'photo.jpg',
    );
    expect(cells(element, 'origin')).toEqual([
      ['Variety 1 · 50 %', 'Ethiopia'],
      ['Variety 2 · 30 %', 'Brazil'],
      ['Variety 3 · 20 %', 'Colombia'],
    ]);
  });

  it('calls a bag empty whose doses add up to it in floating point', async () => {
    // 57 doses of 17.3 g and one of 13.9 g are 999.999999999999 g.
    const grams = [...Array<number>(57).fill(17.3), 13.9].reduce(
      (sum, dose) => sum + dose,
      0,
    );
    usage.set(
      new Map([['blend', { brews: 58, grams, lastBrewAt: undefined }]]),
    );
    const fixture = await open(blend());
    const rest = readable(
      (fixture.nativeElement as HTMLElement).querySelector('app-bean-rest'),
    );

    expect(rest).toBe('0 g of 1,000 g · empty');
  });

  it('shows each variety of a blend as a line with its share', async () => {
    const fixture = await open(blend());

    expect(cells(fixture.nativeElement as HTMLElement, 'origin')).toEqual([
      ['Variety 1 · 50 %', 'Ethiopia'],
      ['Variety 2 · 30 %', 'Brazil'],
      ['Variety 3 · 20 %', 'Colombia'],
    ]);
  });

  it('dates a frozen bean under freshness, with its id, and thaws it from the footer', async () => {
    const frozen = {
      ...kiambu(),
      roastingDate: new Date(NOW - 110 * DAY).toISOString(),
      frozenDate: new Date(NOW - 100 * DAY).toISOString(),
      frozenId: 'TA1',
      frozenStorageType: 'ZIP_LOCK',
      frozenNote: 'Upper drawer',
    } as IBean;
    const fixture = await open(frozen);
    const element = fixture.nativeElement as HTMLElement;

    expect(cells(element, 'freshness').slice(3)).toEqual([
      ['Frozen date', '21.11.2025'],
      ['Frozen id', 'TA1'],
      ['Freezing storage type', en.BEAN_FREEZING_STORAGE_TYPE_ZIP_LOCK],
      ['Frozen notes', 'Upper drawer'],
    ]);
    // The head names it frozen and its roaster; its id stands once, above.
    const line = readable(element.querySelector('app-detail-head p.lines'));
    expect(line).toContain('The Barn');
    expect(line).not.toContain('TA1');
    expect(foot(element)).toEqual(['Brew', en.BEAN_ACTION_THAW]);
    element
      .querySelector<HTMLElement>('ion-footer ion-button.bq-primary')
      .click();
    await fixture.whenStable();
    expect(menu.run.calls.allArgs()).toContain([
      jasmine.anything(),
      BEAN_ACTION.UNFREEZE,
      jasmine.any(Function),
      jasmine.any(Function),
      jasmine.any(Function),
    ]);
  });

  it('heads a portion still frozen with its place and id, and shows the whole roast in the roast log', async () => {
    const portion = (uuid: string, green: number, weight: number) => {
      const bean = kiambu();
      Object.assign(bean, {
        roaster: '',
        weight,
        frozenGroupId: 'bag',
        frozenDate: new Date(NOW - 3 * DAY).toISOString(),
        frozenId: `K1-${uuid}`,
      });
      bean.config.uuid = uuid;
      Object.assign(bean.bean_roast_information, {
        bean_uuid: 'green',
        green_bean_weight: green,
      });
      return bean;
    };
    // The bag left open is stored first, in the group but not frozen.
    const rest = Object.assign(portion('rest', 20, 17), {
      frozenDate: '',
      frozenId: '',
    });
    const portions = [
      rest,
      portion('1', 92, 78),
      portion('2', 92, 78),
      portion('3', 46, 39),
    ];
    stored.set(new Map(portions.map((bean) => [bean.config.uuid, bean])));
    const fixture = await open(portions[3]);
    const element = fixture.nativeElement as HTMLElement;

    expect(readable(element.querySelector('app-detail-head p.lines'))).toBe(
      'Frozen ·, Portion 3 ·, K1-3 ·, Self-roasted ·, Filter',
    );
    const signs = element.querySelectorAll<HTMLElement & { name: string }>(
      'app-detail-head app-card-sign ion-icon',
    );
    expect([...signs].map((sign) => sign.name)).toEqual([
      'beanconqueror-nodo-snowflake',
      'beanconqueror-nodo-flame',
    ]);
    // One portion shows the bar of what is left of it, in the colour of ice.
    expect(
      element
        .querySelector('app-detail-head app-rest-bar')
        .getAttribute('data-tone'),
    ).toBe('frozen');
    expect(cells(element, 'roastLog')).toContain([
      'Whole roast',
      '250 g → 212 g · 3 portions',
    ]);
    expect(foot(element)).toEqual(['Brew', en.BEAN_ACTION_THAW]);
  });

  it('shows the roast log of a bean roasted by the user', async () => {
    const bean = blend();
    Object.assign(bean.bean_roast_information, {
      bean_uuid: 'green',
      roaster_machine: 'machine',
      drop_temperature: 210,
      roast_length: 725,
      first_crack_minute: 480,
      first_crack_temperature: 196,
      second_crack_minute: 0,
      green_bean_weight: 1200,
    });
    const fixture = await open(bean);
    const element = fixture.nativeElement as HTMLElement;

    expect(headings(element)).toContain('Roast log');
    expect(cells(element, 'roastLog')).toEqual([
      ['Roasting machine', 'Aillio Bullet'],
      ['Green bean weight', '1,200 g'],
      ['Weight after roasting', '1,000 g'],
      ['Weight loss', '16.67 % (200 g)'],
      // Shown as a clock, said in words.
      ['Roast length', '12:0512 minutes 5 seconds'],
      ['First crack', '8:00 · 196 °C8 minutes, 196 °C'],
      ['Final temperature of roast', '210 °C'],
    ]);
    for (const key of ['green_bean_weight', 'weight_after']) {
      expect(
        element.querySelector(`.bq-card-value[data-key="${key}"] dd`).classList,
      )
        .withContext(key)
        .toContain('figure');
    }
  });

  it('shows the date but no age of a roast in the future', async () => {
    const fixture = await open({
      ...kiambu(),
      roastingDate: new Date(NOW + 2 * DAY).toISOString(),
    });

    expect(cells(fixture.nativeElement as HTMLElement, 'freshness')).toEqual([
      ['Roast date', '03.03.2026'],
      ['Best date', '19.02.2026'],
    ]);
  });

  it('shows an old bean with numbers stored as text and missing values', async () => {
    const old = {
      ...kiambu(),
      weight: '250',
      cost: null,
      roastingDate: null,
      bestDate: undefined,
      url: null,
      bean_information: [],
    } as unknown as IBean;
    const fixture = await open(old);
    const element = fixture.nativeElement as HTMLElement;

    expect(headings(element)).not.toContain('Freshness');
    expect(headings(element)).not.toContain('Origin');
    expect(cells(element, 'purchase')).toEqual([
      ['Buy date', '09.02.2026'],
      ['Weight', '250 g'],
    ]);
  });

  it('follows the stored bean and a change of the language', async () => {
    const bean = kiambu();
    stored.set(new Map([[bean.config.uuid, bean]]));
    usage.set(
      new Map([['kiambu', { brews: 0, grams: 0.5, lastBrewAt: undefined }]]),
    );
    const fixture = await open(bean);
    const element = fixture.nativeElement as HTMLElement;

    stored.set(
      new Map([[bean.config.uuid, { ...bean, name: 'Kiambu Neu', rating: 3 }]]),
    );
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      VALUE_REST: '{{rest}} g von {{weight}} g',
    });
    translate.use('de');
    await fixture.whenStable();

    expect(readable(element.querySelector('app-detail-head h2'))).toBe(
      'Kiambu Neu',
    );
    expect(readable(element.querySelector('app-bean-rest'))).toContain(
      '249,5 g von 250 g',
    );
  });

  it('leaves to the list beside it what it is asked for, without Back, and closes nothing', async () => {
    const bean = kiambu();
    stored.set(new Map([[bean.config.uuid, bean]]));
    const fixture = TestBed.createComponent(BeansDetailComponent);
    fixture.componentRef.setInput('bean', bean);
    fixture.componentRef.setInput('inPane', true);
    fixture.componentRef.setInput('titleId', 'pane-title');
    const acted: string[] = [];
    fixture.componentInstance.acted.subscribe((role) => acted.push(role));
    fixture.componentInstance.moreAsked.subscribe(() => acted.push('more'));
    fixture.autoDetectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(readable(element.querySelector('#pane-title'))).toBe('Kiambu AA');
    expect(element.querySelector('app-detail-bar .back')).toBeNull();
    for (const key of ['.edit', '.more']) {
      element.querySelector<HTMLElement>(`app-detail-bar ${key}`).click();
    }
    element.querySelector<HTMLElement>('ion-footer .bq-primary').click();
    expect(acted).toEqual([BEAN_ACTION.EDIT, 'more', 'BREW']);
    const helper = TestBed.inject(UIBeanHelper) as jasmine.SpyObj<UIBeanHelper>;
    expect([menu.run.calls.count(), helper.editBean.calls.count()]).toEqual([
      0, 0,
    ]);

    stored.set(new Map());
    await fixture.whenStable();
    const modal = TestBed.inject(
      ModalController,
    ) as jasmine.SpyObj<ModalController>;
    expect(modal.dismiss.calls.count()).toBe(0);
  });

  it('closes once the bean is deleted', async () => {
    const bean = kiambu();
    stored.set(new Map([[bean.config.uuid, bean]]));
    const fixture = await open(bean);
    const modal = TestBed.inject(
      ModalController,
    ) as jasmine.SpyObj<ModalController>;

    stored.set(new Map());
    await fixture.whenStable();

    expect(modal.dismiss.calls.allArgs()).toEqual([
      [{ dismissed: true }, undefined, 'bean-detail'],
    ]);
  });

  it('edits a copy of the shown bean', async () => {
    const bean = blend();
    const fixture = await open(bean);
    const helper = TestBed.inject(UIBeanHelper) as jasmine.SpyObj<UIBeanHelper>;

    await fixture.componentInstance.edit();

    const edited = helper.editBean.calls.mostRecent().args[0];
    expect(edited).toBeInstanceOf(Bean);
    expect(edited.name).toBe('Gamma Blend');
    expect(edited.bean_information).not.toBe(bean.bean_information);
  });

  it('tells the portions of a bought bag apart by place and id, a thawed one by its id', async () => {
    const portions = ['K6', 'K7', 'K8'].map((frozenId, at) => {
      const bean = { ...kiambu(), frozenId, frozenGroupId: 'bag' };
      bean.config = { uuid: frozenId, unix_timestamp: at };
      bean.frozenDate = frozenOn;
      bean.unfrozenDate = at === 0 ? new Date(NOW - DAY).toISOString() : '';
      return bean;
    });
    stored.set(new Map(portions.map((bean) => [bean.config.uuid, bean])));
    const line = async (bean: IBean) =>
      readable(
        ((await open(bean)).nativeElement as HTMLElement).querySelector(
          'app-detail-head p.lines',
        ),
      );

    expect(await line(portions[0])).toBe('Thawed ·, K6 ·, The Barn ·, Filter');
    expect(await line(portions[1])).toBe(
      'Frozen ·, Portion 2 ·, K7 ·, The Barn ·, Filter',
    );
    expect(await line(portions[2])).toContain('Portion 3 ·, K8');
  });

  it('fills five stars to the rating as the card does, also to one stored as text', async () => {
    const stars = async (rating: unknown) => {
      const fixture = await open({ ...kiambu(), rating } as IBean);
      const shown = (fixture.nativeElement as HTMLElement).querySelector(
        'app-card-rating',
      );
      return [
        shown
          ?.querySelector<HTMLElement>('.stars')
          ?.style.getPropertyValue('--share'),
        readable(shown?.querySelector('[aria-hidden]:not(.stars)') ?? null),
      ];
    };

    expect(await stars(4.5)).toEqual(['90%', '4.5']);
    expect(await stars('4')).toEqual(['80%', '4']);
    expect(await stars(0)).toEqual([undefined, '']);
  });

  it('shows the points of the roaster as a figure and a web address without its scheme', async () => {
    const fixture = await open({ ...kiambu(), cupping_points: '86,5' });
    const value = (key: string) =>
      (fixture.nativeElement as HTMLElement).querySelector(
        `.bq-card-value[data-key="${key}"] dd`,
      );

    expect(value('cupping_points').classList).toContain('figure');
    expect(readable(value('cupping_points'))).toBe('86,5');
    expect(readable(value('url'))).toBe('example.com');
  });

  it('shows a rating on a custom scale as a number', async () => {
    settings.bean_rating = 10;
    const fixture = await open({ ...blend(), rating: 7.5 });

    expect(
      readable(
        (fixture.nativeElement as HTMLElement).querySelector('app-card-rating'),
      ),
    ).toContain('7.5/10');
  });

  it('opens the website, the brews and the sheet of the bean', async () => {
    usage.set(
      new Map([['kiambu', { brews: 2, grams: 30, lastBrewAt: undefined }]]),
    );
    const fixture = await open(kiambu());
    const element = fixture.nativeElement as HTMLElement;
    const helper = TestBed.inject(UIHelper) as jasmine.SpyObj<UIHelper>;

    element.querySelector<HTMLButtonElement>('[data-key="url"] button').click();
    element.querySelector<HTMLButtonElement>('.brews').click();
    menu.pick.and.resolveTo(BEAN_ACTION.DELETE);
    element.querySelector<HTMLElement>('app-detail-bar .more').click();
    await fixture.whenStable();

    expect(helper.openExternalWebpage.calls.allArgs()).toEqual([
      ['https://example.com'],
    ]);
    expect(menu.run.calls.allArgs()).toContain([
      jasmine.anything(),
      BEAN_ACTION.SHOW_BREWS,
      jasmine.any(Function),
      jasmine.any(Function),
      jasmine.any(Function),
    ]);
    expect(menu.pick.calls.allArgs()).toContain([
      jasmine.anything(),
      { inDetail: true },
    ]);
    // Deleting or archiving closes the details.
    const [, role, gone] = menu.run.calls.mostRecent().args;
    expect(role).toBe(BEAN_ACTION.DELETE);
    gone();
    expect(
      (
        TestBed.inject(ModalController) as jasmine.SpyObj<ModalController>
      ).dismiss.calls.count(),
    ).toBe(1);
  });

  it('closes for the list to show a bag bought from it, not for one frozen', async () => {
    const fixture = await open(kiambu());
    const showHidden = () => undefined;
    const showInList = jasmine.createSpy('show').and.returnValue(showHidden);
    fixture.componentRef.setInput('showInList', showInList);
    const modals = TestBed.inject(
      ModalController,
    ) as jasmine.SpyObj<ModalController>;
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('app-detail-bar .more')
      .click();
    await fixture.whenStable();
    const show = menu.run.calls.mostRecent().args[3];

    expect(show('portion')).toBeUndefined();
    expect(modals.dismiss.calls.count()).toBe(0);

    expect(show('new', true)).toBe(showHidden);
    expect(showInList).toHaveBeenCalledOnceWith('new', true);
    expect(modals.dismiss.calls.count()).toBe(1);
  });

  it('hands the focus to the list after Undo once it has closed, not while it is open', async () => {
    const fixture = await open(kiambu());
    const undoneInList = jasmine.createSpy('undone');
    fixture.componentRef.setInput('undoneInList', undoneInList);
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('app-detail-bar .more')
      .click();
    await fixture.whenStable();
    const undone = menu.run.calls.mostRecent().args[4];

    undone();
    expect(undoneInList).not.toHaveBeenCalled();

    fixture.destroy();
    undone();
    expect(undoneInList).toHaveBeenCalledTimes(1);
  });

  describe('of a coffee bought several times', () => {
    const bag = (uuid: string, fields: Partial<IBean> = {}) => ({
      ...kiambu(),
      packGroupId: 'kiambu',
      ...fields,
      config: { ...kiambu().config, uuid },
    });
    const way = (fixture: ComponentFixture<BeansDetailComponent>) =>
      [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
          '.way',
        ),
      ].find((each) => readable(each).startsWith('All bags'));
    const first = bag('first');

    beforeEach(() =>
      stored.set(
        new Map(
          [first, bag('second'), bag('past', { finished: true })].map(
            (bean) => [bean.config.uuid, bean],
          ),
        ),
      ),
    );

    it('leads to all its bags, the archived ones counted where they show', async () => {
      storedSettings.set(
        Object.assign(new Settings(), settings, { show_archived_beans: true }),
      );
      const fixture = await open(first);
      expect(readable(way(fixture))).toBe('All bags 3');
      expect(way(fixture).getAttribute('aria-label')).toBe('All bags, 3');

      way(fixture).click();
      await fixture.whenStable();
      expect(menu.run.calls.mostRecent().args[1]).toBe('PACKS');

      storedSettings.set(
        Object.assign(new Settings(), settings, { show_archived_beans: false }),
      );
      await fixture.whenStable();
      expect(readable(way(fixture))).toBe('All bags 2');
    });

    it('only closes where it lies over them, so that no windows pile up', async () => {
      const fixture = await open(first);
      fixture.componentRef.setInput('fromPacks', true);
      fixture.componentRef.setInput('modalId', 'bean-detail-2');
      way(fixture).click();
      await fixture.whenStable();

      expect(menu.run.calls.count()).toBe(0);
      const modal = TestBed.inject(
        ModalController,
      ) as jasmine.SpyObj<ModalController>;
      expect(modal.dismiss.calls.mostRecent().args[2]).toBe('bean-detail-2');
    });
  });

  it('opens nothing for a bean without a website', async () => {
    const fixture = await open({ ...kiambu(), url: '' });
    (
      fixture.componentInstance as unknown as {
        values: { open(key: string): void };
      }
    ).values.open('url');
    const helper = TestBed.inject(UIHelper) as jasmine.SpyObj<UIHelper>;
    expect(helper.openExternalWebpage.calls.count()).toBe(0);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-key="url"]'),
    ).toBeNull();
  });
});
