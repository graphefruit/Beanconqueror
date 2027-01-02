import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import de from '../../../../assets/i18n/de.json';
import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import { BEAN_ACTION } from '../../../../enums/beans/beanAction';
import { IBean } from '../../../../interfaces/bean/iBean';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import type { UIBeanHelper } from '../../../../services/uiBeanHelper';
import { UIHelper } from '../../../../services/uiHelper';
import {
  BeanUsageStore,
  buildBeanUsage,
} from '../../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { rowsOf, toListRows } from '../../../../stores/brews/brew-list-rules';
import {
  BrewUsageStore,
  buildBrewsByRef,
} from '../../../../stores/brews/brew-usage.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { toPlainData } from '../../../../stores/core/read-only';
import { MillStore } from '../../../../stores/mills/mill.store';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { RoastingMachineStore } from '../../../../stores/roasting-machines/roasting-machine.store';
import { RoastIndexStore } from '../../../../stores/roasts/roast-index.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { accessibleName } from '../../../../test-utils/accessible-name';
import { BeanMenu } from '../../bean-menu';
import { BeanPacksComponent } from '../bean-packs.component';

const NOW = Date.parse('2026-12-22T12:00:00.000Z');
const day = (text: string) => `${text}T09:00:00.000Z`;
const at = (text: string) => Date.parse(day(text)) / 1000;

function bag(uuid: string, fields: Partial<IBean> = {}): IBean {
  const bean = Object.assign(new Bean(), {
    name: 'Kiambu AA',
    roaster: 'Rösterei Nord',
    bean_roasting_type: 'FILTER',
    weight: 250,
    packGroupId: 'kiambu',
    aromatics: 'Johannisbeere',
    cost: 16.9,
    ...fields,
  });
  bean.config.uuid = uuid;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

const brew = (bean: string, date: string, fields: object = {}) => ({
  bean,
  bean_weight_in: 18,
  mill: 'c40',
  method_of_preparation: 'v60',
  grind_size: '24',
  config: { uuid: `${bean}-${date}`, unix_timestamp: at(date) },
  ...fields,
});

const OPENED = bag('opened', { roastingDate: day('2026-12-08'), rating: 4.5 });
const FULL = bag('full', { roastingDate: day('2026-12-12'), cost: 17.9 });
const PAST = bag('past', {
  roastingDate: day('2026-10-20'),
  finished: true,
  rating: 4,
  attachments: undefined,
});
const ICE = ['2', '3'].map((number) =>
  bag(`ice${number}`, {
    roastingDate: day('2026-12-19'),
    weight: 80,
    frozenGroupId: 'split',
    frozenDate: day('2026-12-20'),
    frozenId: `B7T4M${number}`,
  }),
);

describe('BeanPacksComponent', () => {
  const entries = signal<readonly IBean[]>([]);
  const brews = signal<readonly unknown[]>([]);
  const settings = signal(toPlainData<ISettings>(new Settings()));
  let fixture: ComponentFixture<BeanPacksComponent>;
  let menu: jasmine.SpyObj<BeanMenu>;
  let detailBean: jasmine.Spy<UIBeanHelper['detailBean']>;
  let dismiss: jasmine.Spy;
  let locale: string;

  beforeEach(() => {
    locale = moment.locale();
    moment.locale('de');
    settings.set({
      ...toPlainData<ISettings>(new Settings()),
      show_archived_beans: true,
      freeze_coffee_beans: true,
      currency: 'EUR',
    });
    brews.set([
      brew('opened', '2026-12-14'),
      brew('opened', '2026-12-22'),
      brew('past', '2026-11-19', { grind_size: '23' }),
    ]);
    menu = jasmine.createSpyObj<BeanMenu>('BeanMenu', [
      'pick',
      'pickPacks',
      'run',
    ]);
    menu.run.and.resolveTo();
    detailBean = jasmine.createSpy('detailBean').and.resolveTo();
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    const byRef = computed(() => buildBrewsByRef(brews(), 'bean'));
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        { provide: UIHelper, useValue: {} },
        {
          provide: BeanStore,
          useValue: {
            entries,
            byUuid: computed(
              () => new Map(entries().map((bean) => [bean.config.uuid, bean])),
            ),
          },
        },
        {
          provide: BeanUsageStore,
          useValue: { usage: computed(() => buildBeanUsage(brews())) },
        },
        {
          provide: BrewUsageStore,
          useValue: {
            storedBrewsOf: (_key: string, uuid: string) =>
              byRef().get(uuid) ?? [],
          },
        },
        {
          provide: MillStore,
          useValue: {
            entries: signal([
              {
                config: { uuid: 'c40' },
                name: 'Comandante C40',
                grind_scale: { kind: 'clicks', min: 0, max: 60 },
                burrs: [],
              },
            ]),
          },
        },
        {
          provide: PreparationStore,
          useValue: {
            entries: signal([{ config: { uuid: 'v60' }, name: 'V60' }]),
          },
        },
        { provide: RoastingMachineStore, useValue: { entries: signal([]) } },
        {
          provide: RoastIndexStore,
          useValue: { index: signal({ byGreenBean: new Map() }) },
        },
        { provide: AppClock, useValue: { today: signal(NOW) } },
        { provide: SettingsStore, useValue: { settings } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });
  afterEach(() => {
    fixture.nativeElement.remove();
    moment.locale(locale);
  });

  const root = () => fixture.nativeElement as HTMLElement;
  const clean = (text: string) =>
    text
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const all = (selector: string) =>
    [...root().querySelectorAll<HTMLElement>(selector)].map((each) =>
      clean(each.textContent),
    );
  /** The parts of the page by what they hold. */
  const parts = () =>
    [...root().querySelectorAll('[data-group]')].map((part) =>
      part.getAttribute('data-group'),
    );
  const rows = (part: string) => {
    const scope = root().querySelector(part);
    return [...scope.querySelectorAll<HTMLElement>('button.open')].map((row) =>
      [...row.querySelectorAll('.name, .end, app-bean-card-line, .description')]
        .map((each) => clean(each.textContent))
        .filter((text) => text !== ''),
    );
  };
  const foot = () =>
    [...root().querySelectorAll('ion-footer ion-button')].map(
      (key) =>
        `${clean(key.textContent)}${key.classList.contains('bq-primary') ? ' red' : ''}`,
    );

  async function open(
    beans: readonly IBean[],
    inputs: Record<string, unknown> = {},
  ): Promise<void> {
    entries.set(beans);
    fixture = TestBed.createComponent(BeanPacksComponent);
    document.body.append(fixture.nativeElement);
    fixture.componentRef.setInput('packs', 'kiambu');
    fixture.componentRef.setInput('menu', menu);
    fixture.componentRef.setInput('details', detailBean);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
  }
  async function tapRow(uuid: string): Promise<void> {
    root().querySelector<HTMLElement>(`#pack-${uuid}`).click();
    await fixture.whenStable();
  }

  it('heads the page with the first bag, as its card does, and has nothing to edit', async () => {
    await open([FULL, OPENED, PAST]);

    expect(all('.name')[0]).toBe('Kiambu AA');
    expect(all('.packs > span')).toEqual([
      '2 Packungen · 464 g',
      '2 Packungen, zusammen 464 Gramm',
    ]);
    expect(all('app-bean-rest')).toEqual([
      '214 g von 250 g · angebrochen14 Tage alt',
    ]);
    expect(root().querySelector('app-detail-bar .edit')).toBeNull();
    expect(root().querySelector('app-detail-bar .more')).not.toBeNull();
  });

  it('lists the bags in stock with what is theirs, when each was brewed with and how it was ground', async () => {
    await open([FULL, OPENED, PAST]);

    expect(rows('[data-group="packs"]')).toEqual([
      [
        'Geröstet 8. Dez.',
        '14 Tage alt',
        '214 g von 250 g · angebrochen · 16,90 €',
        '2 Brühungen · 14. Dez. bis 22. Dez.',
        'Mahlgrad: V60 24 Klicks',
      ],
      ['Geröstet 12. Dez.', '10 Tage alt', '250 g · voll · 17,90 €'],
    ]);
    expect(root().querySelector('.key')).toBeNull();
    expect(clean(accessibleName(root().querySelector('#pack-full')))).toBe(
      'Geröstet 12. Dezember, 10 Tage alt, 250 Gramm, voll, 17,90 €',
    );
  });

  it('leaves the costs out where all bags cost the same', async () => {
    await open([OPENED, { ...FULL, cost: 16.9 }]);
    expect(all('[data-group="packs"] app-bean-card-line')[1]).toBe(
      '250 g · voll',
    );
  });

  it('compares what bags cost with all portions of each, which hold a share of it', async () => {
    const halves = ICE.map((ice) => ({ ...ice, weight: 125, cost: 8.45 }));
    await open([OPENED, { ...FULL, cost: 16.9 }, ...halves]);
    expect(root().textContent).not.toContain('€');

    entries.set([OPENED, { ...FULL, cost: 16.9 }, halves[0]]);
    await fixture.whenStable();
    expect(all('[data-group="packs"] app-bean-card-line')[1]).toBe(
      '250 g · voll · 16,90 €',
    );
  });

  it('says once what the portions of a bag have in common, and the rest at each of them', async () => {
    const [second, third] = ICE.map((ice) => ({
      ...ice,
      aromatics: 'Nuss',
      cost: 0,
      frozenStorageType: 'TUBE' as never,
    }));
    await open([
      OPENED,
      { ...FULL, cost: 16.9 },
      { ...second, frozenNote: 'Regal 3' },
      { ...third, rating: 2 },
    ]);

    const tube = de.BEAN_FREEZING_STORAGE_TYPE_TUBE;
    expect(all('.shared > span')[0]).toBe(
      `${de.BEAN_DATA_AROMATICS}: Nuss · ${de.BEAN_DATA_FROZEN_STORAGE_TYPE}: ${tube}`,
    );
    expect(rows('[data-group="frozen"]').map(([, , line]) => line)).toEqual([
      `Gefroren · 80 g · ${de.BEAN_DATA_FROZEN_NOTE}: Regal 3`,
      'Gefroren · 80 g · Bewertung: 2',
    ]);
    expect(clean(accessibleName(root().querySelector('#pack-ice2')))).toContain(
      `${de.BEAN_DATA_FROZEN_NOTE}: Regal 3`,
    );
  });

  it('opens the gallery from the photo in the head', async () => {
    await open([{ ...OPENED, attachments: ['a.jpg'] }, FULL]);
    const photo = root().querySelector<HTMLElement>('app-detail-head .photo');
    expect(photo.closest('.lead')).not.toBeNull();
    photo.click();
    await fixture.whenStable();
    expect(menu.run.calls.mostRecent().args[1]).toBe(BEAN_ACTION.PHOTO_GALLERY);

    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    try {
      await fixture.whenStable();
      expect(all('app-detail-head .photos')).toEqual([de.DETAIL_PHOTOS_VIEW]);
    } finally {
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
  });

  it('keeps the age in the head once all bags are empty, and leaves it out in their rows', async () => {
    brews.set([brew('opened', '2026-12-22', { bean_weight_in: 250 })]);
    await open([OPENED, { ...PAST, finished: true }]);

    expect(all('app-bean-rest')[0]).toContain('14 Tage alt');
    expect(rows('[data-group="packs"]')[0][1]).not.toContain('Tage alt');
  });

  it('folds the archived bags, each with what it has other than those in stock', async () => {
    await open([OPENED, FULL, PAST]);
    const key = () => root().querySelector<HTMLElement>('.archive button');

    expect(accessibleName(key())).toBe('Im Archiv, 1 Packung');
    expect(key().getAttribute('aria-expanded')).toBe('false');
    expect(root().querySelector('#pack-past')).toBeNull();
    expect(key().closest('h4')).not.toBeNull();

    key().click();
    await fixture.whenStable();
    expect(rows('.archive')).toEqual([
      [
        'Geröstet 20. Okt.',
        '250 g · 16,90 € · Bewertung: 4',
        '1 Brühung · 19. Nov.',
        'Mahlgrad: V60 23 Klicks',
      ],
    ]);

    settings.update((each) => ({ ...each, show_archived_beans: false }));
    await fixture.whenStable();
    expect(root().querySelector('.archive')).toBeNull();
  });

  it('has the frozen bags in a part of their own, a split one over its portions', async () => {
    const whole = bag('whole', {
      roastingDate: day('2026-12-01'),
      frozenDate: day('2026-12-02'),
      frozenId: 'A3F9K2',
    });
    await open([OPENED, FULL, whole, ...ICE, PAST]);

    expect(parts().slice(0, 2)).toEqual(['packs', 'frozen']);
    const part = root().querySelector('[data-group="frozen"]');
    expect(
      accessibleName(part.querySelector('h3, h2')).replace(/\s+/g, ' '),
    ).toContain('Gefroren, 2 Packungen');
    expect(all('.bag')).toEqual([
      'Geröstet 19. Dez.160 g in 2 Portionen · 33,80 €',
    ]);
    expect(rows('[data-group="frozen"]')).toEqual([
      [
        'Geröstet 1. Dez.',
        '1 Tag alt',
        'Gefroren · A3F9K2 · 250 g · voll · 16,90 €',
      ],
      ['Portion 1', 'B7T4M2', 'Gefroren · 80 g'],
      ['Portion 2', 'B7T4M3', 'Gefroren · 80 g'],
    ]);
    // Between two cards the archived ones have one of their own.
    expect(root().querySelector('.alone .archive h3')).not.toBeNull();
  });

  it('says what the freezer holds where no bag is open', async () => {
    await open([...ICE, PAST]);

    expect(all('.instead > span')).toEqual([
      '1 Packung gefroren · 160 g in 2 Portionen',
      '1 Packung gefroren, 160 Gramm in 2 Portionen',
    ]);
    expect(root().querySelector('.packs')).toBeNull();
    expect(foot()).toEqual(['Nachkaufen red']);
  });

  it('says that all are archived and lists them without a fold', async () => {
    await open([PAST, { ...PAST, config: { ...PAST.config, uuid: 'past2' } }]);

    expect(all('.instead')).toEqual(['Alle archiviert']);
    expect(root().querySelector('.archive')).toBeNull();
    expect(rows('[data-group="packs"]').length).toBe(2);
    expect(foot()).toEqual(['Nachkaufen red']);
  });

  it('names the grind size to begin with and those of earlier bags', async () => {
    await open([OPENED, FULL, PAST]);

    expect(all('.grinds li > *')).toEqual([
      'V60 · , Comandante C40',
      '24 Klicks',
      '24 Klicks',
      'Startwert, aus der Packung vom 8. Dez.',
      'Startwert, aus der Packung vom 8. Dezember',
      'Früher 23 Klicks (20. Okt.)',
      'Früher 23 Klicks (20. Oktober)',
    ]);
  });

  it('says of a grind size that its bag has no roast date', async () => {
    const undated = { ...FULL, roastingDate: '', buyDate: '' };
    brews.set([
      brew('opened', '2026-12-14'),
      brew('full', '2026-12-20', { grind_size: '22' }),
    ]);
    await open([OPENED, undated]);
    const lines = () => all('.grinds .line');
    expect(lines()).toEqual([
      'Startwert, aus einer Packung ohne Röstdatum',
      'Früher 24 Klicks (8. Dez.)',
    ]);

    brews.update((every) => [
      ...every,
      brew('opened', '2026-12-22', { grind_size: '23' }),
    ]);
    await fixture.whenStable();
    expect(lines()).toEqual([
      'Startwert, aus der Packung vom 8. Dez.',
      'Früher 22 Klicks (ohne Röstdatum)',
    ]);
  });

  it('shows only the values all bags share, in their order', async () => {
    await open([
      { ...OPENED, url: 'https://example.org', note: 'Mine' },
      { ...FULL, url: 'https://example.org' },
    ]);
    expect(parts()).toEqual(['packs', 'grind', 'roast', 'tasting', 'purchase']);

    entries.set([OPENED, { ...FULL, aromatics: 'Nuss' }]);
    await fixture.whenStable();
    expect(parts()).toEqual(['packs', 'grind', 'roast']);
    expect(all('[data-group="packs"] app-bean-card-line')[1]).toContain(
      `${de.BEAN_DATA_AROMATICS}: Nuss`,
    );
  });

  it('bears fields of older data: no name of a method, no weight, a number as text', async () => {
    await open([
      { ...OPENED, weight: null, rating: '4' as never, attachments: null },
      { ...FULL, roastingDate: null, cost: '17,90' as never },
    ]);
    expect(rows('[data-group="packs"]')[1][0]).toBe('ohne Röstdatum');
    expect(rows('[data-group="packs"]')[0][2]).toContain(
      'Gewicht nicht erfasst',
    );
  });

  it('brews with the first bag and buys again at the foot, and separates at the end', async () => {
    await open([OPENED, FULL]);
    expect(foot()).toEqual(['Nachkaufen', 'Brühen red']);

    const [rebuy, brewing] = root().querySelectorAll<HTMLElement>(
      'ion-footer ion-button',
    );
    brewing.click();
    rebuy.click();
    root().querySelector<HTMLElement>('.ways .danger').click();
    await fixture.whenStable();
    expect(
      menu.run.calls.allArgs().map(([bean, role]) => [bean.config.uuid, role]),
    ).toEqual([
      ['opened', 'BREW'],
      ['opened', BEAN_ACTION.REPEAT],
      ['opened', 'SEPARATE'],
    ]);
  });

  it('counts the brews of all bags as their list does, one with two of them once, and opens it', async () => {
    const both = brew('opened', '2026-12-20', {
      bean_parts: [
        { bean: 'opened', grind_weight: 9 },
        { bean: 'full', grind_weight: 9 },
      ],
    });
    brews.update((all) => [...all, both]);
    await open([OPENED, FULL, PAST]);
    const list = rowsOf(toListRows(brews()), 'bean', [
      'opened',
      'full',
      'past',
    ]);

    const way = root().querySelector<HTMLElement>('.ways .way');
    expect(list.length).toBe(4);
    expect(clean(way.textContent)).toBe('Brühungen aller Packungen 4');
    expect(way.getAttribute('aria-label')).toBe('Brühungen aller Packungen, 4');
    way.click();
    expect(menu.run.calls.mostRecent().args[1]).toBe('PACK_BREWS');

    brews.set([]);
    await fixture.whenStable();
    expect(all('.ways .way')).toEqual(['Packungen trennen']);
  });

  it('fills its heart with any bag in stock that is a favourite', async () => {
    await open([OPENED, { ...FULL, favourite: true }]);
    const pressed = () =>
      root().querySelector('.heart').getAttribute('aria-pressed');
    expect(pressed()).toBe('true');

    entries.set([OPENED, FULL, { ...PAST, favourite: true }]);
    await fixture.whenStable();
    expect(pressed()).toBe('false');
  });

  it('opens the sheet of a bag from its row, and its details over the page with the way back to it', async () => {
    await open([OPENED, FULL, ...ICE]);
    menu.pick.and.resolveTo(BEAN_ACTION.DETAIL);

    await tapRow('full');
    expect(menu.pick.calls.mostRecent().args).toEqual([
      FULL,
      { portion: false, pack: true },
    ]);
    const [bean, , , fromPacks] = detailBean.calls.mostRecent().args;
    expect([bean.config.uuid, fromPacks]).toEqual(['full', true]);

    await tapRow('ice2');
    expect(menu.pick.calls.mostRecent().args[1]).toEqual({ portion: true });
  });

  it('offers in the sheet of "…" what goes for all of them', async () => {
    await open([OPENED, FULL]);
    menu.pickPacks.and.resolveTo('SEPARATE');
    root().querySelector<HTMLElement>('app-detail-bar .more').click();
    await fixture.whenStable();

    expect(menu.pickPacks.calls.mostRecent().args).toEqual([
      OPENED,
      { inDetail: true, grouped: true },
    ]);
    expect(menu.run.calls.mostRecent().args[1]).toBe('SEPARATE');
  });

  describe('of a bag in no group', () => {
    const portions = [
      { ...ICE[0], packGroupId: '' },
      { ...ICE[1], packGroupId: '' },
      {
        ...bag('thawed', {
          roastingDate: day('2026-12-19'),
          weight: 60,
          frozenDate: day('2026-12-20'),
          unfrozenDate: day('2026-12-21'),
          frozenId: 'K6',
          frozenGroupId: 'split',
        }),
        packGroupId: '',
      },
    ];

    it('shows its portions frozen and thawed, and how fresh they are', async () => {
      await open(portions, { packs: 'split' });

      expect(parts()).toEqual([
        'frozen',
        'thawed',
        'freshness',
        'roast',
        'tasting',
      ]);
      expect(all('app-bean-rest')).toEqual([
        '160 g in 2 Portionengefroren seit 20. Dez.',
      ]);
      expect(all('[data-group="frozen"] h3, [data-group="frozen"] h2')).toEqual(
        ['Gefroren'],
      );
      expect(rows('[data-group="thawed"]')).toEqual([
        ['Geröstet 19. Dez.', '2 Tage alt', 'Aufgetaut · K6 · 60 g · voll'],
      ]);
      expect(root().querySelector('.ways')).toBeNull();
      expect(foot()).toEqual(['Nachkaufen']);
    });

    it('has container and note of the freezer with its portions', async () => {
      await open(
        [
          { ...portions[0], frozenNote: 'Hinten links' },
          portions[1],
          portions[2],
        ],
        { packs: 'split' },
      );
      const note = `${de.BEAN_DATA_FROZEN_NOTE}: Hinten links`;
      expect(rows('[data-group="frozen"]').map(([, , line]) => line)).toEqual([
        `Gefroren · 80 g · ${note}`,
        'Gefroren · 80 g',
      ]);

      entries.update(([first, second, third]) => [
        first,
        { ...second, frozenNote: 'Hinten links' },
        third,
      ]);
      await fixture.whenStable();
      expect(all('.shared > span')[0]).toBe(note);
    });

    it('lists the rest left open when it was split before them', async () => {
      await open(
        [...portions, { ...OPENED, packGroupId: '', frozenGroupId: 'split' }],
        { packs: 'split' },
      );
      expect(parts().slice(0, 3)).toEqual(['packs', 'frozen', 'thawed']);
    });
  });

  describe('led to a part of it', () => {
    it('unfolds the archived bags and has the focus there', async () => {
      await open([OPENED, FULL, PAST], { target: { part: 'archive' } });
      fixture.componentInstance.ionViewDidEnter();
      await fixture.whenStable();
      const key = root().querySelector('.archive button');
      expect(key.getAttribute('aria-expanded')).toBe('true');
      expect(document.activeElement).toBe(key);
    });

    it('lights up the frozen ones and has the focus on the first', async () => {
      await open([OPENED, FULL, ...ICE], {
        target: { part: 'frozen' },
        inPane: true,
      });
      expect(root().querySelectorAll('li.fresh').length).toBe(2);
      expect(document.activeElement.id).toBe('pack-ice2');

      let reached = 0;
      fixture.componentInstance.reached.subscribe(() => reached++);
      fixture.componentRef.setInput('target', { part: 'frozen' });
      await fixture.whenStable();
      expect(reached).toBe(1);
    });
  });

  describe('once a bag changed', () => {
    const showInList = jasmine.createSpy('showInList');
    const undoneInList = jasmine.createSpy('undoneInList');
    const change = (uuid: string, fields: Partial<IBean>) =>
      entries.update((every) =>
        every.map((bean) =>
          bean.config.uuid === uuid ? { ...bean, ...fields } : bean,
        ),
      );
    beforeEach(() => {
      showInList.calls.reset();
      undoneInList.calls.reset();
    });
    const inputs = { showInList, undoneInList, modalId: 'bean-packs-1' };

    it('stays while two are left, with the focus on the first', async () => {
      await open([OPENED, FULL, PAST], inputs);
      menu.pick.and.resolveTo('TAKE_OUT');
      menu.run.and.callFake((_bean, _role, _gone, show) => {
        change('opened', { packGroupId: '' });
        show('opened');
        return Promise.resolve();
      });
      await tapRow('opened');

      expect(dismiss).not.toHaveBeenCalled();
      expect(showInList).not.toHaveBeenCalled();
      expect(document.activeElement.id).toBe('pack-full');
    });

    it('leads to joining another bag, and has the focus on the first of all then', async () => {
      const other = bag('other', { packGroupId: '' });
      await open([OPENED, FULL, other], inputs);
      menu.run.and.callFake((_bean, role, _gone, show) => {
        expect(role).toBe('JOIN');
        change('other', { packGroupId: OPENED.packGroupId });
        show('opened');
        return Promise.resolve();
      });
      const ways = [...root().querySelectorAll<HTMLElement>('.ways .way')];
      ways.find((way) => way.ariaHasPopup === 'dialog').click();
      await fixture.whenStable();

      expect(root().querySelectorAll('app-bean-pack-rows li').length).toBe(3);
      expect(showInList).not.toHaveBeenCalled();
      expect(document.activeElement.className).toContain('open');
      // None is left to join.
      expect(root().querySelectorAll('.ways [aria-haspopup]').length).toBe(0);
    });

    it('leads a bag in portions to joining as well, and to nothing else', async () => {
      const split = { frozenGroupId: 'split', packGroupId: '' };
      await open(
        [bag('p1', split), bag('p2', split), bag('other', { packGroupId: '' })],
        { ...inputs, packs: 'split' },
      );
      expect(root().querySelectorAll('.ways .way').length).toBe(1);
      expect(root().querySelectorAll('.ways [aria-haspopup]').length).toBe(1);
    });

    it('closes once the bags are separated, and the list shows the first', async () => {
      await open([OPENED, FULL], inputs);
      menu.run.and.callFake((_bean, _role, _gone, show) => {
        change('opened', { packGroupId: '' });
        change('full', { packGroupId: '' });
        show('opened');
        return Promise.resolve();
      });
      root().querySelector<HTMLElement>('.ways .danger').click();
      await fixture.whenStable();

      expect(dismiss).toHaveBeenCalledOnceWith(
        { dismissed: true },
        undefined,
        'bean-packs-1',
      );
      expect(showInList).toHaveBeenCalledOnceWith('opened', undefined);

      fixture.destroy();
      menu.run.calls.mostRecent().args[4]();
      expect(undoneInList).toHaveBeenCalledTimes(1);
    });

    it('shows a bag bought again here, or in the list where it has a card of its own', async () => {
      await open([OPENED, FULL], inputs);
      const bought = bag('bought', { roastingDate: day('2026-12-21') });
      menu.run.and.callFake((_bean, _role, _gone, show) => {
        entries.update((every) => [...every, bought]);
        show('bought', true);
        return Promise.resolve();
      });
      const rebuy = () =>
        root().querySelector<HTMLElement>('ion-footer ion-button').click();
      rebuy();
      await fixture.whenStable();
      expect(document.activeElement.id).toBe('pack-bought');
      expect(
        root().querySelector('#pack-bought').closest('li').className,
      ).toContain('fresh');
      expect(dismiss).not.toHaveBeenCalled();

      menu.run.and.callFake((_bean, _role, _gone, show) => {
        entries.update((every) => [
          ...every,
          bag('apart', { packGroupId: '' }),
        ]);
        show('apart', true);
        return Promise.resolve();
      });
      rebuy();
      await fixture.whenStable();
      expect(dismiss).toHaveBeenCalledTimes(1);
      expect(showInList).toHaveBeenCalledOnceWith('apart', true);
    });

    it('says in the column which bag leads now, and hands editing and details to the list', async () => {
      await open([OPENED, FULL, PAST], { ...inputs, inPane: true });
      const acted: unknown[] = [];
      const leads: string[] = [];
      fixture.componentInstance.acted.subscribe((each) => acted.push(each));
      fixture.componentInstance.leads.subscribe((uuid) => leads.push(uuid));
      expect(root().querySelector('.back')).toBeNull();

      menu.pick.and.resolveTo(BEAN_ACTION.EDIT);
      await tapRow('full');
      menu.pick.and.resolveTo(BEAN_ACTION.DETAIL);
      await tapRow('full');
      expect(acted).toEqual([
        { bean: FULL, role: BEAN_ACTION.EDIT },
        { bean: FULL, role: BEAN_ACTION.DETAIL },
      ]);
      expect(detailBean).not.toHaveBeenCalled();

      menu.pick.and.resolveTo('TAKE_OUT');
      menu.run.and.callFake((_bean, _role, _gone, show) => {
        change('opened', { packGroupId: '' });
        show('opened');
        return Promise.resolve();
      });
      await tapRow('opened');
      expect(leads).toEqual(['full']);
    });
  });
});
