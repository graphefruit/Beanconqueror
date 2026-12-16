import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Bean } from '../../../../classes/bean/bean';
import { BeanListViewParameter } from '../../../../classes/parameter/beanListViewParameter';
import { Settings } from '../../../../classes/settings/settings';
import { IBean } from '../../../../interfaces/bean/iBean';
import { IBeanParameter } from '../../../../interfaces/parameter/iBeanParameter';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import {
  BEAN_CARD_KEYS,
  BeanCardKey,
} from '../../../../stores/beans/bean-field-rows-rules';
import {
  BeanUsage,
  BeanUsageStore,
} from '../../../../stores/beans/bean-usage.store';
import { DeepReadonly, toPlainData } from '../../../../stores/core/read-only';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BeanCardComponent } from '../bean-card.component';

const NOW = Date.parse('2026-03-01T08:00:00.000Z');
const DAY = 86_400_000;

function stored(fields: Partial<IBean> = {}): IBean {
  const bean = new Bean();
  Object.assign(bean, {
    name: 'Kiambu AA',
    roaster: 'The Barn',
    weight: 250,
    rating: 4,
    favourite: true,
    roastingDate: new Date(NOW - 19 * DAY).toISOString(),
    ...fields,
  });
  bean.bean_information = [{ country: 'Kenia' } as never];
  bean.config.uuid = fields.config?.uuid ?? 'kiambu';
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

/** The values of the card as the concept draws it. */
const CONCEPT: readonly BeanCardKey[] = [
  'roaster',
  'country',
  'weight',
  'rating',
  'roastingDate',
];

function card(keys: readonly BeanCardKey[]): IBeanParameter {
  const set = new BeanListViewParameter();
  for (const key of BEAN_CARD_KEYS) {
    set[key] = keys.includes(key);
  }
  return toPlainData<IBeanParameter>(set);
}

describe('BeanCardComponent', () => {
  const usage = signal(new Map<string, BeanUsage>());
  const settings = signal<DeepReadonly<ISettings>>(
    toPlainData<ISettings>(new Settings()),
  );
  let fixture: ComponentFixture<BeanCardComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }
  function text(selector: string): string {
    return (element().querySelector(selector)?.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function sub(): string {
    return [...element().querySelectorAll('.sub .part')]
      .map((part) => part.textContent)
      .join(' · ');
  }
  function filled(): number {
    return element().querySelectorAll('.segment.filled').length;
  }
  /** The name of the button of the card, as a screen reader says it. */
  function said(): string {
    return text('button.head .title');
  }

  async function show(
    bean: IBean,
    inputs: Record<string, unknown> = {},
  ): Promise<void> {
    fixture.componentRef.setInput('bean', bean);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    spyOn(Date, 'now').and.returnValue(NOW);
    usage.set(
      new Map([
        [
          'kiambu',
          { brews: 4, grams: 72, lastBrewAt: NOW / 1000 - DAY / 1000 },
        ],
      ]),
    );
    settings.set({
      ...toPlainData<ISettings>(new Settings()),
      freeze_coffee_beans: true,
      bean_visible_list_view_parameters: card(CONCEPT),
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: BeanUsageStore, useValue: { usage } },
        { provide: SettingsStore, useValue: { settings } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      BREW_DATA_RATING: 'Bewertung',
      VALUE_RATING_SAID: '{{rating}} von {{max}}',
      BEAN_SORT_BEAN_AGE: 'Bohnenalter',
      BEAN_AGE: { DAYS_OTHER: '{{count}} Tage', DAYS_ONE: '{{count}} Tag' },
      BEAN_CARD_REMAINING_BREWS_OTHER:
        'Restmenge, reicht für {{count}} Brühungen',
      BEAN_CARD_REMAINING_EMPTY: 'Restmenge: leer',
      BEAN_CARD_REMAINING_GRAMS: 'Restmenge {{grams}} g',
      BEAN_CARD_THAWED: 'Aufgetaut',
      BEAN_CARD_PORTIONS_OTHER: '{{count}} Portionen',
      BEAN_CARD_PORTION: 'Portion {{number}}',
      BEAN_CARD_FROZEN_ON: 'Eingefroren am {{date}}',
      BEAN_DATA_FROZEN_ID: 'Gefrier ID',
      BEAN_CARD_BREWS: 'Brühungen',
      BEAN_DATA_DECAFFEINATED: 'Entkoffeiniert',
      BEAN_DATA_ROASTING_DATE: 'Röstdatum',
      LAST_USE: 'Zuletzt verwendet',
      PREPARATION_LIST_YESTERDAY: 'gestern',
      PREPARATION_LIST_DATE: 'D. MMM',
      PREPARATION_LIST_DATE_YEAR: 'D. MMM YYYY',
      POPOVER_BREWS_OPTION_TOGGLE_FAVOURITE: 'Favorit',
      FROZEN_BEANS: 'Gefroren',
      ARCHIVED: 'Archiviert',
      EDIT: 'Bearbeiten',
      BEAN_ACTION_BREW: 'Brühen',
      POPOVER_UNFREEZE_COFFEE_BEAN: 'Auftauen',
      BEANS_UNARCHIVE: 'Zurückholen',
      A11Y: { SELF_ROASTED: 'Selbst geröstet' },
    });
    translate.use('de');
    fixture = TestBed.createComponent(BeanCardComponent);
  });

  it('shows name, roaster and country, the bar, rating with heart and the age', async () => {
    await show(stored());

    expect(text('.title .first')).toBe('Kiambu');
    expect(sub()).toBe('The Barn · Kenia');
    // 178 of 250 g left: three of four segments.
    expect(filled()).toBe(3);
    expect(element().querySelector('.bar.low')).toBeNull();
    expect(text('app-card-values')).toContain('Bewertung');
    expect(text('app-card-values')).toContain('4');
    expect(element().querySelector('.marks .heart')).not.toBeNull();
    expect(element().querySelector('app-card-values .star')).not.toBeNull();
    expect(text('app-card-values')).toContain('19 Tage');
    // The words of the bar are said, not shown.
    expect(text('.values')).not.toContain('reicht');
  });

  it('says the card in the order shown, with the rest of the bag in words', async () => {
    await show(stored());

    expect(said()).toBe(
      'Kiambu AA, The Barn, Kenia, Restmenge, reicht für 9 Brühungen, Bewertung 4 von 5, Favorit, Bohnenalter 19 Tage',
    );
  });

  it('says the card anew when the language of the app changes', async () => {
    await show(stored());
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      BREW_DATA_RATING: 'Rating',
      VALUE_RATING_SAID: '{{rating}} of {{max}}',
      BEAN_SORT_BEAN_AGE: 'Bean age',
      BEAN_AGE: { DAYS_OTHER: '{{count}} days', DAYS_ONE: '{{count}} day' },
      BEAN_CARD_REMAINING_BREWS_OTHER: 'Remaining, enough for {{count}} brews',
      POPOVER_BREWS_OPTION_TOGGLE_FAVOURITE: 'Favourite',
    });

    translate.use('en');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(said()).toBe(
      'Kiambu AA, The Barn, Kenia, Remaining, enough for 9 brews, Rating 4 of 5, Favourite, Bean age 19 days',
    );
  });

  it('marks a nearly empty bag, an empty one and one without a weight', async () => {
    await show(stored({ weight: 80 }));
    expect(filled()).toBe(1);
    expect(element().querySelector('.bar.low')).not.toBeNull();

    await show(stored({ weight: 72 }));
    expect(filled()).toBe(0);
    expect(said()).toContain('Restmenge: leer');

    await show(stored({ weight: 0 }));
    expect(element().querySelector('.bar')).toBeNull();
    expect(said()).not.toContain('Restmenge');
  });

  it('says the grams left of a bean without brews', async () => {
    usage.set(new Map());
    await show(stored());

    expect(said()).toContain('Restmenge 250 g');
  });

  it('shows self-roasted instead of the roaster, the traits in their own line, and leaves out rating and age without a value', async () => {
    await show(
      stored({
        decaffeinated: true,
        frozenDate: new Date(NOW - 40 * DAY).toISOString(),
        unfrozenDate: new Date(NOW - 2 * DAY).toISOString(),
        rating: 0,
        favourite: false,
        roastingDate: '',
        bean_roast_information: {
          ...new Bean().bean_roast_information,
          bean_uuid: 'green',
        },
      }),
    );

    expect(sub()).toBe('Selbst geröstet · Kenia');
    expect(text('.traits')).toBe('Entkoffeiniert · Aufgetaut');
    expect(text('app-card-values')).toBe('');
    expect(element().querySelector('.heart')).toBeNull();
    expect(said()).toContain(
      'Selbst geröstet, Kenia, Entkoffeiniert, Aufgetaut',
    );
    expect(said()).not.toContain('Bewertung');
  });

  it('names a frozen bag with its id, and an archived bean as archived', async () => {
    await show(
      stored({
        frozenDate: new Date(NOW - DAY).toISOString(),
        frozenId: 'KO1',
        finished: true,
      }),
    );

    expect(sub()).toBe('Gefroren · KO1');
    expect(text('.side')).toBe('Archiviert');
    expect(said()).toMatch(/, Archiviert$/);
  });

  it('adds roast date, brews and last use when open, then Edit and Brew', async () => {
    const actions: string[] = [];
    let more = 0;
    fixture.componentInstance.action.subscribe((role) => actions.push(role));
    fixture.componentInstance.more.subscribe(() => more++);
    await show(stored(), { expanded: true });

    const facts = [...element().querySelectorAll('.facts > div')].map(
      (fact) => [
        fact.querySelector('dt')?.textContent,
        fact.querySelector('dd [aria-hidden]')?.textContent,
      ],
    );
    // After the values the view adds when open.
    expect(facts.slice(-3).map(([label]) => label)).toEqual([
      'Röstdatum',
      'Brühungen',
      'Zuletzt verwendet',
    ]);
    expect(facts.slice(-2).map(([, value]) => value)).toEqual(['4', 'gestern']);
    const buttons = [
      ...element().querySelectorAll<HTMLButtonElement>(
        'app-card-actions button',
      ),
    ];
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      'Bearbeiten',
      'Brühen',
      '',
    ]);
    buttons[1].click();
    buttons[2].click();
    expect(actions).toEqual(['BREW']);
    expect(more).toBe(1);
  });

  describe('in the view of the list', () => {
    function facts(): string[] {
      return [...element().querySelectorAll('.facts > div')].map(
        (fact) =>
          `${fact.querySelector('dt')?.textContent}: ${fact.querySelector('dd [aria-hidden]')?.textContent}`,
      );
    }

    beforeEach(() => {
      settings.set({
        ...settings(),
        bean_manage_parameters: card(['aromatics']),
      });
    });

    it('shows only the name and the age in compact', async () => {
      await show(stored(), { level: 'compact' });

      expect(sub()).toBe('');
      expect(element().querySelector('.bar')).toBeNull();
      expect(text('app-card-values')).toContain('19 Tage');
      expect(text('app-card-values')).not.toContain('Bewertung');
      expect(said()).not.toContain('The Barn');
      // No line between head and values in compact; standard draws one.
      expect(element().querySelector('.rule')).toBeNull();
      await show(stored(), { level: 'standard' });
      expect(element().querySelector('.rule')).not.toBeNull();
    });

    it('adds the rest of standard in words when a compact card opens', async () => {
      await show(stored(), { level: 'compact', expanded: true });

      expect(facts().slice(0, 4)).toEqual([
        'BEAN_DATA_ROASTER: The Barn',
        'BEAN_DATA_COUNTRY: Kenia',
        'BEAN_SORT_WEIGHT_REMAINING: Restmenge, reicht für 9 Brühungen',
        'Bewertung: ★ 4',
      ]);
    });

    it('lists the further values of the view above the portions of an opened frozen bag', async () => {
      const portions = ['P1', 'P2'].map((frozenId) =>
        stored({
          aromatics: 'Kirsche',
          frozenDate: new Date(NOW - DAY).toISOString(),
          frozenId,
          config: { uuid: frozenId, unix_timestamp: 1 },
        }),
      );
      await show(portions[0], { portions, expanded: true });

      expect(facts()).toEqual(['BEAN_DATA_AROMATICS: Kirsche']);
      expect(element().querySelector('.facts + .bag')).not.toBeNull();
    });

    it('shows the first six values of a stored choice of more, also with damaged views', async () => {
      settings.set({
        ...settings(),
        bean_visible_list_view_parameters: toPlainData<IBeanParameter>(
          new BeanListViewParameter(),
        ),
        bean_card_view: { compact: 'rating', order: 3 } as never,
      });
      await show(stored({ cost: 12, aromatics: 'Kirsche' }));

      // The roaster below the name, the bar, rating, age and two more: six.
      expect(sub()).toBe('The Barn');
      expect(element().querySelector('.bar')).not.toBeNull();
      expect(element().querySelectorAll('.bq-card-value').length).toBe(4);
    });

    it('adds the values of detailed when a standard card opens, and shows them closed in detailed', async () => {
      const bean = stored({ aromatics: 'Kirsche' });
      await show(bean, { expanded: true });
      expect(facts()[0]).toBe('BEAN_DATA_AROMATICS: Kirsche');
      expect(text('app-card-values')).not.toContain('Kirsche');

      await show(bean, { level: 'detailed', expanded: false });
      expect(text('app-card-values')).toContain('Kirsche');
      expect(sub()).toBe('The Barn · Kenia');
    });
  });

  it('offers thawing on a frozen bean and taking back an archived one', async () => {
    await show(stored({ frozenDate: new Date(NOW - DAY).toISOString() }), {
      expanded: true,
    });
    expect(text('app-card-actions')).toContain('Auftauen');

    await show(stored({ finished: true }), { expanded: true });
    expect(text('app-card-actions')).toContain('Zurückholen');
  });

  it('lists the portions of a frozen bag under their day, each a row that opens its sheet', async () => {
    const frozen = new Date(NOW - DAY).toISOString();
    // The second portion was made first: it is portion 1 in any list order.
    const portions = [
      ['P1', 20],
      ['P2', 10],
    ].map(([frozenId, at]) =>
      stored({
        frozenDate: frozen,
        frozenId: frozenId as string,
        weight: 25,
        config: {
          uuid: frozenId,
          unix_timestamp: at,
        } as IBean['config'],
      }),
    );
    const opened: string[] = [];
    fixture.componentInstance.portion.subscribe((bean) =>
      opened.push(bean.config.uuid),
    );
    await show(portions[0], { portions, expanded: true });

    expect(sub()).toBe('Gefroren · P1 · 2 Portionen');
    expect(text('.frozen-on')).toMatch(/^Eingefroren am \d+\. /);
    const rows = [
      ...element().querySelectorAll<HTMLButtonElement>('.portions button'),
    ];
    expect(
      rows.map((row) => row.textContent?.replace(/\s+/g, ' ').trim()),
    ).toEqual(['Portion 1 · 25 g P2', 'Portion 2 · 25 g P1']);
    expect(
      rows.map((row) =>
        row.getAttribute('aria-label')?.replace(/\u00a0/g, ' '),
      ),
    ).toEqual([
      'Portion 1, 25 g, Gefrier ID P2',
      'Portion 2, 25 g, Gefrier ID P1',
    ]);
    expect(rows[0].getAttribute('aria-haspopup')).toBe('dialog');
    expect(rows[0].querySelector('svg')).not.toBeNull();
    expect(element().querySelector('app-card-actions')).toBeNull();
    rows[1].click();
    expect(opened).toEqual(['P1']);
  });

  it('shows the values chosen for the card, at most six, in the order of the card', async () => {
    settings.update((each) => ({
      ...each,
      bean_visible_list_view_parameters: card([
        'rating',
        'aromatics',
        'buyDate',
      ]),
    }));
    TestBed.inject(TranslateService).setTranslation(
      'de',
      { BEAN_DATA_AROMATICS: 'Aromen', BEAN_DATA_BUY_DATE: 'Kaufdatum' },
      true,
    );
    await show(
      stored({
        aromatics: 'Kirsche',
        buyDate: '2026-02-10T10:00:00.000Z',
      }),
    );

    // Off the card: roaster, country, the bar and the age.
    expect(sub()).toBe('');
    expect(element().querySelector('.bar')).toBeNull();
    const labels = [...element().querySelectorAll('.bq-card-value-label')].map(
      (label) => label.textContent,
    );
    expect(labels).toEqual(['Bewertung', 'Kaufdatum', 'Aromen']);
    expect(text('app-card-values')).toContain('Kirsche');
    // The date as the other dates of the card; the format is the language's.
    expect(text('app-card-values')).toContain('Kaufdatum10.');
    expect(said()).toMatch(/Kaufdatum 10\. .+, Aromen Kirsche$/);
    expect(said()).not.toContain('Restmenge');
    expect(said()).not.toContain('Bohnenalter');
  });

  it('keeps the heart of a favourite at the end of the head, without the rating on the card', async () => {
    settings.update((each) => ({
      ...each,
      bean_visible_list_view_parameters: card([]),
    }));
    await show(stored());

    expect(element().querySelector('.marks .heart')).not.toBeNull();
    // Said with the name; the icon is only shown.
    expect(
      element().querySelector('.marks .heart').getAttribute('aria-hidden'),
    ).toBe('true');
    expect(element().querySelector('.star')).toBeNull();
    // The rating is not chosen: the heart takes no label "Rating".
    expect(element().querySelector('.bq-card-value-label')).toBeNull();
    expect(said()).toContain('Favorit');
    expect(said()).not.toContain('Bewertung');
  });
});
