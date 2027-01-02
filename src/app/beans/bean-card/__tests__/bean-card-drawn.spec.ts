import { Component, signal, ViewEncapsulation } from '@angular/core';

import moment from 'moment';

import de from '../../../../assets/i18n/de.json';
import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import { IBean } from '../../../../interfaces/bean/iBean';
import { IBeanParameter } from '../../../../interfaces/parameter/iBeanParameter';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { LongPressTime } from '../../../../services/long-press-time';
import { PackCards } from '../../../../stores/beans/bean-list-rules';
import {
  BeanUsage,
  BeanUsageStore,
} from '../../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { CardLevel } from '../../../../stores/core/card-level-rules';
import { DeepReadonly, toPlainData } from '../../../../stores/core/read-only';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { accessibleName } from '../../../../test-utils/accessible-name';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { BeanCardComponent } from '../bean-card.component';

const NOW = new Date(2026, 2, 1, 9).getTime();
const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(NOW - days * DAY).toISOString();

const usage = signal(new Map<string, BeanUsage>());
const settings = signal<DeepReadonly<ISettings>>(
  toPlainData<ISettings>(new Settings()),
);

/** A bean as stored; `origin` is the one of its origins. */
function stored(
  fields: Partial<IBean> = {},
  origin: Partial<IBean['bean_information'][number]> = {},
): IBean {
  const bean = new Bean();
  Object.assign(bean, {
    name: 'Daterra Sweet Collection',
    roaster: 'Kaffeewerk Süd',
    weight: 1000,
    cost: 34,
    rating: 4,
    roastingDate: daysAgo(12),
    roast: 'CITY_ROAST',
    roast_range: 3.5,
    bean_roasting_type: 'ESPRESSO',
    aromatics: 'Haselnuss, Milchschokolade',
    ...fields,
  });
  bean.bean_information = [
    { country: 'Brasilien', processing: 'Pulped Natural', ...origin } as never,
  ];
  bean.config.uuid = fields.config?.uuid ?? 'daterra';
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

@Component({
  imports: [BeanCardComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
    '../../../../theme/_outline-pill.scss',
  ],
  template: `<div class="page bq-page" [style.width.px]="width()">
    <app-bean-card
      [bean]="bean()"
      [portions]="portions()"
      [packs]="packs()"
      [level]="level()"
      [expanded]="expanded()"
      (toggled)="told.push('toggled')"
      (favourite)="told.push('favourite')"
      (more)="told.push('more')"
      (action)="told.push($event)"
      (portionAction)="
        told.push($event.role + ' ' + $event.portion.config.uuid)
      "
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  public readonly bean = signal<IBean>(stored());
  public readonly portions = signal<IBean[]>([]);
  public readonly packs = signal<PackCards<DeepReadonly<IBean>>>(undefined);
  public readonly level = signal<CardLevel>('standard');
  public readonly expanded = signal(false);
  public readonly told: string[] = [];
}

describe('BeanCardComponent as it is drawn', () => {
  const part = new DrawnPart<HostComponent>();
  let locale: string;

  const plain = (text: string) =>
    text
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const text = (selector: string) =>
    plain(
      part
        .all(selector)
        .map((each) => each.textContent)
        .join(' '),
    );
  /** What the card says with its name. */
  const said = () => text('button.head .title');
  const keys = () =>
    part
      .all<HTMLButtonElement>('app-card-actions button:not(.details)')
      .filter((key) => key.offsetWidth > 0)
      .map((key) => key.getAttribute('aria-label') ?? key.textContent.trim());
  const tile = () => part.find('app-thumb');
  const symbol = () =>
    part.find<HTMLElement & { name: string }>('app-thumb ion-icon').name;
  /** "Label: value" of what an open card adds. */
  const opened = () =>
    part
      .all('.extra .bq-card-value')
      .map(
        (cell) =>
          `${cell.querySelector('dt').textContent}: ${plain(cell.querySelector('dd > span').textContent)}`,
      );

  /** The page in this width and size of text, which the app has noticed. */
  async function sized(width: number, size = 100): Promise<void> {
    await part.resize(width, size);
    refreshTextScale(document);
    await part.drawn();
  }
  async function show(
    bean: IBean,
    changes: {
      level?: CardLevel;
      expanded?: boolean;
      portions?: IBean[];
      packs?: IBean[];
    } = {},
  ): Promise<void> {
    part.host.bean.set(bean);
    part.host.portions.set(changes.portions ?? []);
    const { packs } = changes;
    part.host.packs.set(
      packs && {
        group: 'group',
        beans: packs,
        total: { packs: packs.length, portions: 0 },
      },
    );
    part.host.level.set(changes.level ?? 'standard');
    part.host.expanded.set(changes.expanded ?? false);
    await part.drawn();
  }
  function choose(fields: Partial<IBeanParameter>): void {
    settings.update((each) => ({
      ...each,
      bean_visible_list_view_parameters: {
        ...each.bean_visible_list_view_parameters,
        ...fields,
      },
    }));
  }
  const bag = (count: number, fields: (at: number) => Partial<IBean>) =>
    Array.from({ length: count }, (_, at) =>
      stored({
        weight: 60,
        frozenDate: daysAgo(10),
        frozenGroupId: 'bag',
        frozenId: `K${at + 1}`,
        ...fields(at),
        config: { uuid: `p${at + 1}`, unix_timestamp: at },
      }),
    );

  beforeEach(async () => {
    locale = moment.locale();
    moment.locale('de');
    spyOn(Date, 'now').and.returnValue(NOW);
    usage.set(
      new Map([['daterra', { brews: 21, grams: 380, lastBrewAt: NOW / 1000 }]]),
    );
    settings.set({
      ...toPlainData<ISettings>(new Settings()),
      freeze_coffee_beans: true,
    });
    await part.open(HostComponent, [
      { provide: BeanStore, useValue: { entries: signal([]) } },
      { provide: BeanUsageStore, useValue: { usage } },
      { provide: SettingsStore, useValue: { settings } },
      { provide: LongPressTime, useValue: { ms: () => 1 } },
    ]);
  });
  afterEach(() => {
    part.close();
    refreshTextScale(document);
    moment.locale(locale);
  });

  describe('closed', () => {
    it('shows picture, name, line, rating, quiet values, rest, age and bar at their places', () => {
      const card = part.place('app-list-row');
      const inCard = (selector: string) => {
        const { from, to, top, bottom } = part.place(selector);
        return [from - card.from, top - card.top, to - from, bottom - top].map(
          Math.round,
        );
      };
      expect(inCard('app-thumb')).toEqual([12, 13, 48, 48]);
      expect(inCard('.title').slice(0, 2)).toEqual([72, 11]);
      expect(text('.second .parts')).toBe('Kaffeewerk Süd · Espresso');
      expect(Math.abs(inCard('.second')[1] - 35)).toBeLessThanOrEqual(1);
      expect(text('app-bean-quiet-values')).toBe(
        `${de.BEAN_DATA_ROAST_NAME_TYPE} City roast ${de.BEAN_SORT_MIX} Single Origin ${de.BEAN_DATA_COST} 34,00 €`,
      );
      expect(text('app-bean-rest .text')).toBe('620 g von 1.000 g');
      expect(text('app-bean-rest .age')).toBe('12 Tage alt');
      const [from, , width, height] = inCard('app-rest-bar');
      expect([from, width, height]).toEqual([12, 334, 8]);
      // The heart is 44 both ways, its symbol 22 in the line of the name.
      expect(inCard('button.heart')).toEqual([286, 0, 44, 44]);
      expect(Math.abs(card.bottom - card.top - 136)).toBeLessThanOrEqual(2);
    });

    it('says name, roaster, category, rest, age and favourite, in this order', async () => {
      await show(stored({ favourite: true }));
      expect(said()).toBe(
        'Daterra Sweet Collection, Kaffeewerk Süd, Espresso, Rest 620 von 1.000 Gramm, 12 Tage alt, Favorit',
      );
    });

    it('names a nearly empty bag and an empty one in words beside what is left', async () => {
      usage.set(
        new Map([['daterra', { brews: 9, grams: 986, lastBrewAt: 1 }]]),
      );
      await show(stored());
      expect(text('app-bean-rest .text')).toBe('14 g von 1.000 g · fast leer');
      expect(part.find('app-rest-bar').getAttribute('data-tone')).toBe('low');
      expect(said()).toContain('Rest 14 von 1.000 Gramm, fast leer');

      await show(stored({ weight: 380 }));
      await show(stored({ weight: 900 }));
      expect(text('app-bean-rest .text')).toBe('0 g von 900 g · leer');
      expect(said()).toContain('Rest 0 von 900 Gramm, leer');
    });

    it('has only picture, name, heart and arrow where the bean holds nothing else', async () => {
      await show({
        ...stored({
          roaster: '',
          weight: 0,
          cost: 0,
          rating: 0,
          roastingDate: '',
          roast: 'UNKNOWN' as IBean['roast'],
          roast_range: 0,
          bean_roasting_type: 'UNKNOWN' as IBean['bean_roasting_type'],
          beanMix: 'UNKNOWN' as IBean['beanMix'],
          aromatics: '',
        }),
        bean_information: [],
      });

      expect(text('app-list-row')).toBe('Daterra Sweet Collection');
      expect(part.all('button').length).toBe(2);
      const card = part.place('app-list-row');
      expect(card.bottom - card.top).toBe(74);
    });

    it('survives a stored bean with numbers as text, null and missing fields', async () => {
      await show({
        ...stored(),
        weight: '250' as never,
        cost: '16.9' as never,
        rating: null,
        roaster: null,
        roastingDate: null,
        aromatics: undefined,
        frozenDate: null,
        unfrozenDate: undefined,
        attachments: undefined,
        bean_information: undefined,
      });

      expect(said()).toMatch(/^Daterra Sweet Collection, Espresso/);
      expect(text('app-card-rating')).toBe('');
    });

    it('draws the rating as stars on a scale of stars, else as points', async () => {
      await show(stored({ rating: 4.5 }));
      const stars = part.find('app-card-rating .stars');
      expect(stars.style.getPropertyValue('--share')).toBe('90%');
      expect(text('app-card-rating [aria-hidden]:not(.stars)')).toBe('4,5');
      expect(text('app-card-rating .visually-hidden')).toBe(
        `${de.BREW_DATA_RATING} 4,5 von 5`,
      );

      // Older data hold it as text.
      await show(stored({ rating: '4' as never }));
      expect(text('app-card-rating [aria-hidden]:not(.stars)')).toBe('4');

      settings.update((each) => ({ ...each, bean_rating: 10 }));
      await show(stored({ rating: 8 }));
      expect(part.all('app-card-rating .stars').length).toBe(0);
      expect(text('app-card-rating [aria-hidden]')).toBe('8/10');
    });

    it('names the price of a kilogram behind the cost, but not of a bag of one or without a weight', async () => {
      const cost = () => text('app-bean-quiet-values [data-key=cost] dd');
      await show(stored({ weight: 250, cost: 16.9 }));
      expect(cost()).toBe('16,90 € (67,60 €/kg)');

      await show(stored({ weight: 1000, cost: 16.9 }));
      expect(cost()).toBe('16,90 €');
      await show(stored({ weight: 0, cost: 16.9 }));
      expect(cost()).toBe('16,90 €');
    });

    it('wraps a long value of the quiet line within the card', async () => {
      choose({
        processing: true,
        country: true,
        roast: false,
        beanMix: false,
        cost: false,
        aromatics: false,
      });
      for (const width of [320, 390]) {
        await sized(width);
        await show(
          stored(
            {},
            {
              country: 'Demokratische Republik Kongo',
              processing: 'Kohlensäuremaischung mit verlängerter Trocknung',
            },
          ),
        );
        const inner = part.place('app-list-row').to - 12;
        for (const key of ['processing', 'country']) {
          expect(
            part.place(`app-bean-quiet-values [data-key=${key}]`).to,
          ).toBeLessThanOrEqual(inner);
        }
      }
    });

    it('says a date with its month written out, in the quiet line and by subject', async () => {
      choose({ bestDate: true });
      const bean = stored({ bestDate: '2025-12-11T10:00:00.000Z' });
      for (const [level, list] of [
        ['standard', 'app-bean-quiet-values'],
        ['detailed', 'app-bean-value-groups'],
      ] as const) {
        await show(bean, { level });
        const value = `${list} [data-key=bestDate] dd`;
        expect(text(`${value} [aria-hidden]`)).toBe('11. Dez. 2025');
        expect(text(`${value} .visually-hidden`)).toBe('11. Dezember 2025');
      }
    });

    it('shows that a weight was not recorded in the place of the rest', async () => {
      await show(stored({ weight: 0 }));
      expect(text('app-bean-rest .text')).toBe('Gewicht nicht erfasst');
      const [rest, age, card] = ['.text', '.age']
        .map((selector) => part.place(`app-bean-rest ${selector}`))
        .concat(part.place('app-list-row'));
      expect(rest.from).toBe(card.from + 12);
      expect(age.to).toBe(card.to - 12);
      expect(part.all('app-rest-bar').length).toBe(0);

      choose({ weight: false });
      await part.drawn();
      expect(part.all('app-bean-rest .text').length).toBe(0);
    });
  });

  describe('its picture', () => {
    it('is the photo, or the coffee bean in the colour of its roast, where photos are off as well', async () => {
      expect(symbol()).toBe('beanconqueror-nodo-coffee-bean');
      expect(tile().getAttribute('data-roast')).toBe('4');

      await show(stored({ attachments: ['beans/daterra.jpg'] }));
      expect(part.all('app-thumb async-image').length).toBe(1);

      choose({ attachments: false });
      await part.drawn();
      expect(part.all('app-thumb async-image').length).toBe(0);
      expect(symbol()).toBe('beanconqueror-nodo-coffee-bean');
    });

    it('is a snowflake for a frozen bean, and is left out in compact and with large text', async () => {
      await show(stored({ frozenDate: daysAgo(3) }));
      expect(symbol()).toBe('beanconqueror-nodo-snowflake');
      expect(tile().getAttribute('data-roast')).toBeNull();

      await show(stored(), { level: 'compact' });
      expect(part.all('app-thumb').length).toBe(0);
      await show(stored());
      expect(part.all('app-thumb').length).toBe(1);
      await sized(390, 200);
      expect(part.all('app-thumb').length).toBe(0);
    });
  });

  describe('the heart', () => {
    it('is tapped without opening the card, and a long press on it opens no sheet', async () => {
      const heart = part.find<HTMLButtonElement>('button.heart');
      heart.click();
      expect(part.host.told).toEqual(['favourite']);

      const press = () => new Event('touchstart', { bubbles: true });
      heart.dispatchEvent(press());
      await new Promise((done) => setTimeout(done, 20));
      expect(part.host.told).toEqual(['favourite']);

      part.find('button.head').dispatchEvent(press());
      await new Promise((done) => setTimeout(done, 20));
      expect(part.host.told).toEqual(['favourite', 'more']);
      // A new touch: the click after this one is no end of a long press.
      window.dispatchEvent(press());
    });
  });

  describe('compact', () => {
    it('keeps age, a short bar and what is left in one line', async () => {
      await show(stored(), { level: 'compact' });

      expect(text('app-bean-rest .age')).toBe('12 Tage alt');
      expect(text('app-bean-rest .text')).toBe('620 g');
      const [age, bar, rest] = ['.age', 'app-rest-bar', '.text'].map(
        (selector) => part.place(`app-bean-rest ${selector}`),
      );
      expect(age.to).toBeLessThan(bar.from);
      expect(bar.to).toBeLessThan(rest.from);
      expect(bar.to - bar.from).toBeCloseTo(150, 0);
      expect(bar.top).toBeGreaterThan(rest.top);
      expect(bar.bottom).toBeLessThan(rest.bottom);
    });

    it('names a state below it, of a frozen bean in the place of its age', async () => {
      await show(
        stored({
          frozenDate: daysAgo(40),
          unfrozenDate: daysAgo(2),
          frozenId: 'K6',
        }),
        { level: 'compact' },
      );
      expect(text('.lower')).toBe('Aufgetaut · K6');

      await show(stored({ frozenDate: daysAgo(3), frozenId: 'K7' }), {
        level: 'compact',
      });
      expect(text('app-bean-rest')).toBe('620 gGefroren · K7');
      expect(part.all('app-bean-rest .age').length).toBe(0);
      expect(part.all('.lower').length).toBe(0);
    });

    it('says of a bag of portions since when it is frozen and how many they are', async () => {
      const portions = bag(3, () => ({}));
      await show(portions[0], { level: 'compact', portions });

      expect(text('app-bean-rest')).toBe(
        '180 gGefroren · seit 19. Feb. · 3 Portionen',
      );
      expect(part.all('app-rest-bar').length).toBe(0);
    });

    it('counts a bag whose portions have no weight once', async () => {
      const portions = bag(3, () => ({ weight: 0 }));
      await show(portions[0], { level: 'compact', portions });

      expect(text('app-bean-rest')).toBe('3 PortionenGefroren · seit 19. Feb.');
    });

    it('opens without moving its head, the rating first and the degree of roast with its colour and scale', async () => {
      choose({ roast: false, roast_range: true });
      await show(stored(), { level: 'compact' });
      const closed = part.place('.below').bottom;
      await show(stored(), { level: 'compact', expanded: true });

      expect(part.place('.below').bottom).toBe(closed);
      expect(part.find('.values').clientHeight).toBe(0);
      expect(opened()[0]).toBe(`${de.BREW_DATA_RATING}: ★ 4`);
      const degree = '.extra [data-key=roast_range]';
      expect(text(`${degree} .piece`)).toBe('3,5 von 5');
      expect(part.all(`${degree} app-roast-swatch`).length).toBe(1);
    });
  });

  describe('detailed', () => {
    it('puts the values in groups, each under its name beside them', async () => {
      await show(stored(), { level: 'detailed' });

      const groups = part.all('app-bean-value-groups .group').map((group) => ({
        name: group.querySelector('.name').textContent.trim(),
        values: [...group.querySelectorAll('dl > div')].map((value) =>
          plain(
            `${value.querySelector('dt').textContent}: ${value.querySelector('dd').textContent}`,
          ),
        ),
      }));
      expect(groups).toEqual([
        {
          name: de.BEAN_DETAIL_GROUP_ROAST,
          values: [
            `${de.BEAN_DATA_ROAST_NAME_TYPE}: City roast`,
            `${de.BEAN_DATA_ROAST_NAME}: 3,5 von 5`,
            `${de.BEAN_SORT_MIX}: Single Origin`,
          ],
        },
        {
          name: de.BEAN_CARD_GROUP_AROMAS,
          values: [`${de.BEAN_DATA_AROMATICS}: Haselnuss, Milchschokolade`],
        },
        {
          name: de.BEAN_DETAIL_GROUP_ORIGIN,
          values: [
            `${de.BEAN_DATA_COUNTRY}: Brasilien`,
            `${de.BEAN_DATA_PROCESSING}: Pulped Natural`,
          ],
        },
        {
          name: de.BEAN_DETAIL_GROUP_PURCHASE,
          values: [`${de.BEAN_DATA_COST}: 34,00 €`],
        },
      ]);
      const [name, values] = ['.name', 'dl'].map((selector) =>
        part.place(`app-bean-value-groups .group ${selector}`),
      );
      expect(values.from - name.from).toBe(120);
      expect(Math.abs(name.top - values.top)).toBeLessThanOrEqual(2);

      // On a narrow card the name stands above.
      await sized(320);
      const narrow = ['.name', 'dl'].map((selector) =>
        part.place(`app-bean-value-groups .group ${selector}`),
      );
      expect(narrow[0].from).toBe(narrow[1].from);
      expect(narrow[1].top).toBeGreaterThanOrEqual(narrow[0].bottom);
    });

    it('shows the note in two lines at most, and none where notes are off', async () => {
      const note = 'Saftig und klar, am besten erst nach zwei Wochen. '.repeat(
        6,
      );
      await show(stored({ note }), { level: 'detailed' });
      const shown = part.find('.note dd');
      expect(shown.clientHeight).toBeLessThan(45);
      expect(shown.scrollHeight).toBeGreaterThan(shown.clientHeight);

      choose({ note: false });
      await part.drawn();
      expect(part.all('.note').length).toBe(0);
    });
  });

  describe('open', () => {
    it('adds further values, roast date, brews and last use, then the keys of a bean in stock', async () => {
      await show(stored(), { expanded: true });

      expect(opened().slice(-3)).toEqual([
        'Röstdatum: 17. Feb.',
        'Brühungen: 21',
        `${de.LAST_USE}: ${de.PREPARATION_LIST_TODAY}`,
      ]);
      expect(text('app-card-actions .details')).toBe('Alle Details');
      expect(keys()).toEqual([
        'Nachkaufen',
        'Brühen',
        'Bearbeiten',
        'Weitere Aktionen für Daterra Sweet Collection',
      ]);
      expect(text('.bq-primary')).toBe('Brühen');
      part
        .all<HTMLButtonElement>('app-card-actions button')
        .forEach((key) => key.click());
      expect(part.host.told).toEqual([
        'DETAIL',
        'REPEAT',
        'BREW',
        'EDIT',
        'more',
      ]);
    });

    it('offers thawing where freezing is on, else brewing, and taking an archived one back', async () => {
      const main = () => text('.bq-primary');
      const frozen = stored({ frozenDate: daysAgo(3) });
      await show(frozen, { expanded: true });
      expect(main()).toBe('Auftauen');

      settings.update((each) => ({ ...each, freeze_coffee_beans: false }));
      await part.drawn();
      expect(main()).toBe('Brühen');

      await show(stored({ finished: true }), { expanded: true });
      expect(main()).toBe('Zurückholen');
      // An archived bag is not one to take coffee from: no rest and no bar.
      expect(part.all('app-rest-bar').length).toBe(0);
      expect(said()).not.toContain('Rest');
    });

    it('says when a single bean was frozen, and its paused age once', async () => {
      const frozen = stored({ frozenDate: daysAgo(3) });
      await show(frozen, { expanded: true });
      expect(text('app-bean-rest .age')).toBe('9 Tage alt · pausiert');
      expect(part.find('app-rest-bar').getAttribute('data-tone')).toBe(
        'frozen',
      );
      expect(text('.second .parts')).toBe(
        'Gefroren · Kaffeewerk Süd · Espresso',
      );
      expect(opened()).toContain('Eingefroren am: 26. Feb.');
      expect(opened().join()).not.toContain('pausiert');

      // Compact has no room for the age of a frozen bean: it follows when open.
      await show(frozen, { expanded: true, level: 'compact' });
      expect(opened()).toContain('Bohnenalter: 9 Tage alt · pausiert');
    });

    it('lists the paused age of a frozen bean once where its age is off the closed card', async () => {
      const frozen = stored({ frozenDate: daysAgo(3) });
      const ages = () => opened().filter((value) => value.includes('pausiert'));
      const once = ['Bohnenalter: 9 Tage alt · pausiert'];
      settings.update((each) => ({
        ...each,
        bean_card_view: { compact: ['weight'] },
      }));
      await show(frozen, { expanded: true, level: 'compact' });
      expect(ages()).toEqual(once);

      settings.update((each) => ({
        ...each,
        bean_card_view: { detailed: ['roastingDate'] },
      }));
      choose({ roastingDate: false });
      await show(frozen, { expanded: true });
      expect(ages()).toEqual(once);
    });

    it('names the rest of a frozen bean only where the weight is chosen', async () => {
      settings.update((each) => ({
        ...each,
        bean_card_view: { detailed: ['weight'] },
      }));
      choose({ weight: false });
      await show(stored({ frozenDate: daysAgo(3) }), { expanded: true });

      expect(part.all('app-bean-rest .text').length).toBe(0);
      expect(said()).not.toContain('Rest');
      expect(opened()).toContain(
        `${de.BEAN_SORT_WEIGHT_REMAINING}: 620 g von 1.000 g`,
      );
    });

    it('names container and note of the freezer, also thawed and with freezing off', async () => {
      const kept = {
        frozenStorageType: 'TUBE' as IBean['frozenStorageType'],
        frozenNote: 'Ganz unten',
      };
      const lines = () =>
        part.all('.freezer').map((line) => plain(line.textContent));
      const both = [
        'Behälter für das Einfrieren Rohr',
        'Notizen zum Einfrieren Ganz unten',
      ];
      await show(stored({ frozenDate: daysAgo(3), ...kept }), {
        expanded: true,
      });
      expect(lines()).toEqual(both);

      settings.update((each) => ({ ...each, freeze_coffee_beans: false }));
      await show(
        stored({
          frozenDate: daysAgo(40),
          unfrozenDate: daysAgo(3),
          ...kept,
        }),
        { expanded: true },
      );
      expect(lines()).toEqual(both);

      await show(stored(), { expanded: true });
      expect(lines()).toEqual([]);
    });
  });

  describe('the portions of a bag', () => {
    const rows = () => part.all('app-bean-pack-rows li');
    /** What each row shows, with its key. */
    const shown = () =>
      rows().map((row) =>
        plain(
          [...row.querySelectorAll('.shown, .key')]
            .map((each) => each.textContent)
            .join(' '),
        ),
      );

    it('have a blue piece each and their sum, and a second edge below the card', async () => {
      const portions = bag(3, () => ({}));
      await show(portions[0], { portions });

      expect(text('app-bean-rest .text')).toBe('180 g in 3 Portionen');
      expect(text('app-bean-rest .age')).toBe('2 Tage alt · pausiert');
      expect(part.all('app-rest-bar .part').length).toBe(3);
      expect(part.find('app-rest-bar').getAttribute('data-tone')).toBe(
        'frozen',
      );
      expect(said()).toContain('180 Gramm in 3 Portionen');
      const edge = (selector: string) =>
        getComputedStyle(part.find(selector), '::before').content;
      expect(edge('app-list-row')).not.toBe('none');
      await show(stored());
      expect(edge('app-list-row')).toBe('none');
    });

    it('have a row each with id, state, what is left and "Thaw", with freezing off "Brew"', async () => {
      const portions = bag(3, () => ({}));
      await show(portions[0], { portions, expanded: true });

      expect(shown()).toEqual([
        'Portion 1K1Gefroren · 60 g Auftauen',
        'Portion 2K2Gefroren · 60 g Auftauen',
        'Portion 3K3Gefroren · 60 g Auftauen',
      ]);
      const [open, thaw] = rows()[1].querySelectorAll('button');
      expect(plain(accessibleName(open))).toBe(
        `Portion 2, 60 g, ${de.BEAN_DATA_FROZEN_ID} K2`,
      );
      expect(thaw.getAttribute('aria-label')).toBe('Auftauen, Portion 2, K2');
      thaw.click();
      expect(part.host.told).toEqual(['UNFREEZE p2']);
      expect(keys()).toEqual([
        'Nachkaufen',
        'Alle Details',
        'Weitere Aktionen für Daterra Sweet Collection',
      ]);

      settings.update((each) => ({ ...each, freeze_coffee_beans: false }));
      await part.drawn();
      rows()[0].querySelectorAll('button')[1].click();
      expect(part.host.told).toEqual(['UNFREEZE p2', 'BREW p1']);
    });

    it('name their container once where it is the same, else each in its row', async () => {
      const tube = 'TUBE' as IBean['frozenStorageType'];
      const jar = 'COFFEE_JAR' as IBean['frozenStorageType'];
      const same = bag(2, () => ({ frozenStorageType: tube }));
      await show(same[0], { portions: same, expanded: true });
      expect(text('.freezer')).toBe('Behälter für das Einfrieren Rohr');
      expect(text('app-bean-pack-rows')).not.toContain('Rohr');

      const other = bag(2, (at) => ({
        frozenStorageType: at === 0 ? tube : jar,
      }));
      await show(other[0], { portions: other, expanded: true });
      expect(part.all('.freezer').length).toBe(0);
      expect(shown()).toEqual([
        jasmine.stringContaining('Behälter für das Einfrieren: Rohr'),
        jasmine.stringContaining('Behälter für das Einfrieren: Kaffeedose'),
      ]);
    });

    it('are still counted once archived, shown and said, without grams and bar', async () => {
      const portions = bag(3, () => ({
        finished: true,
        unfrozenDate: daysAgo(3),
      }));
      for (const level of ['compact', 'standard', 'detailed'] as const) {
        await show(portions[0], { level, portions });
        expect(text('app-bean-rest .text'))
          .withContext(level)
          .toBe('3 Portionen');
        expect(said()).withContext(level).toContain(', 3 Portionen, ');
        expect(part.all('app-rest-bar').length).toBe(0);
      }
    });

    it('begin well below the day on which all were thawed', async () => {
      const portions = bag(2, () => ({ unfrozenDate: daysAgo(3) }));
      await show(portions[0], { portions, expanded: true });

      expect(text('.thawed-on')).toContain('Aufgetaut · ');
      expect(
        part.place('app-bean-pack-rows li').top -
          part.place('.thawed-on').bottom,
      ).toBe(8);
    });

    it('are empty once used up, in words, with an empty bar and in their rows', async () => {
      const portions = bag(2, () => ({ unfrozenDate: daysAgo(3) }));
      usage.set(
        new Map(
          ['p1', 'p2'].map((uuid) => [
            uuid,
            { brews: 3, grams: 60, lastBrewAt: NOW / 1000 },
          ]),
        ),
      );
      await show(portions[0], { portions, expanded: true });

      expect(text('app-bean-rest .text')).toBe('0 g in 2 Portionen · leer');
      expect(
        part.find('app-rest-bar').style.getPropertyValue('--bq-rest'),
      ).toBe('0');
      expect(said()).toContain('0 Gramm in 2 Portionen, leer');
      expect(text('app-bean-pack-rows li:first-child .parts')).toBe(
        'Aufgetaut · 0 g',
      );
    });

    it('say in the row which one has no weight where the others have one', async () => {
      const portions = bag(3, (at) => ({ weight: at === 1 ? 0 : 60 }));
      await show(portions[0], { portions, expanded: true });

      expect(text('app-bean-rest .text')).toBe('120 g in 3 Portionen');
      expect(
        rows().map((row) => plain(row.querySelector('.parts').textContent)),
      ).toEqual([
        'Gefroren · 60 g',
        'Gefroren · Gewicht nicht erfasst',
        'Gefroren · 60 g',
      ]);
      expect(accessibleName(rows()[1].querySelector('.open'))).toContain(
        'Gewicht nicht erfasst',
      );
    });

    it('show five of seven, then all, with the focus on the first that came', async () => {
      const seven = bag(7, () => ({}));
      await show(seven[0], { portions: seven, expanded: true });
      expect(rows().length).toBe(5);
      // "All portions" begins where the rows above it do.
      const words = document.createRange();
      words.selectNodeContents(part.find('app-more-row .text'));
      expect(words.getBoundingClientRect().left).toBeCloseTo(
        part.find('app-bean-pack-rows .name').getBoundingClientRect().left,
        0,
      );

      part.find<HTMLButtonElement>('app-more-row button').click();
      await part.drawn();
      await new Promise((done) => requestAnimationFrame(done));
      expect(rows().length).toBe(7);
      expect(accessibleName(document.activeElement)).toMatch(/^Portion 6, /);
    });
  });

  describe('several bags of one coffee', () => {
    const packs = [
      stored({ roastingDate: daysAgo(14) }),
      stored({ config: { uuid: 'b' } as never, roastingDate: daysAgo(3) }),
    ];

    it('begin right below the one line of the opened card', async () => {
      await show(packs[0], { packs, level: 'detailed', expanded: true });

      // Nothing else is opened above the rows.
      expect(part.all('.extra .bq-card-value').length).toBe(0);
      expect(part.place('app-bean-pack-rows li').top).toBeCloseTo(
        part.place('app-list-row .rule').bottom,
        0,
      );
      expect(
        getComputedStyle(part.find('app-bean-pack-rows li')).borderTopWidth,
      ).toBe('0px');
    });

    it('have a line of their own below values they share', async () => {
      await show(packs[0], { packs, expanded: true });
      expect(part.all('.extra .bq-card-value').length).toBeGreaterThan(0);
      expect(
        getComputedStyle(part.find('app-bean-pack-rows li')).borderTopWidth,
      ).toBe('1px');
    });

    it('never hyphenate the word for how far they are used', async () => {
      await show(packs[0], { packs, expanded: true });
      const words = part
        .all('app-bean-card-line .whole, app-bean-rest .state')
        .map((word) => [
          plain(word.textContent),
          getComputedStyle(word).hyphens,
        ]);
      expect(words).toEqual([
        ['angebrochen', 'manual'],
        ['angebrochen', 'manual'],
        ['voll', 'manual'],
      ]);
    });
  });

  it('wraps a unit within the card at 320 with text of 200 %', async () => {
    const dear = { weight: 12.5, cost: 1234.5 };
    await sized(320, 200);
    for (const level of ['compact', 'standard', 'detailed'] as const) {
      settings.update((each) => ({
        ...each,
        bean_card_view: {
          [level === 'compact' ? 'standard' : 'detailed']: ['cost'],
        },
      }));
      for (const bean of [
        stored(dear),
        stored({ ...dear, frozenDate: daysAgo(3), roastingDate: daysAgo(14) }),
      ]) {
        await show(bean, { level, expanded: true });
        const inner = part.place('app-list-row').to - 12;
        for (const each of part.all('.bq-figure, .piece, .age, .text')) {
          expect(part.place(each).to)
            .withContext(`${level}: ${each.textContent}`)
            .toBeLessThanOrEqual(inner);
        }
      }
    }
  });

  for (const [width, size] of [
    [320, 100],
    [320, 200],
    [390, 200],
    [1180, 100],
  ]) {
    it(`cuts nothing and overlaps nothing at ${width} with text of ${size} %`, async () => {
      const long = {
        name: 'Ethiopia Gesha Village Lot 74 Anaerobic Natural',
        roaster: 'Kleine Trommelrösterei am Hafen',
        rating: 4.5,
      };
      const portions = bag(3, () => long);
      await sized(width, size);
      for (const level of ['compact', 'standard', 'detailed'] as const) {
        for (const shown of [
          [stored(long), []] as const,
          [stored({ ...long, frozenDate: daysAgo(3) }), []] as const,
          [portions[0], portions] as const,
        ]) {
          await show(shown[0], {
            level,
            portions: [...shown[1]],
            expanded: true,
          });
          const card = part.place('app-list-row');
          for (const each of part.all(
            '.title, .second, app-bean-quiet-values, app-bean-rest span, app-bean-value-groups, app-bean-pack-rows button, app-card-actions button, .bq-card-value',
          )) {
            if (each.offsetWidth === 0) {
              continue;
            }
            const { from, to } = part.place(each);
            expect(from).toBeGreaterThanOrEqual(card.from);
            expect(to)
              .withContext(`${level}: ${each.className} ${each.textContent}`)
              .toBeLessThanOrEqual(card.to);
          }
          const name = part.place('.title');
          const heart = part.place('button.heart ion-icon');
          expect(
            name.to <= heart.from + 1 || name.bottom <= heart.top + 1,
          ).toBeTrue();
        }
      }
    });
  }
});
