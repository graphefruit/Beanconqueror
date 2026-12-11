import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import { IBean } from '../../../../interfaces/bean/iBean';
import { ISettings } from '../../../../interfaces/settings/iSettings';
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
    return (
      element().querySelector('button.head')?.getAttribute('aria-label') ?? ''
    );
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
    });
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: BeanUsageStore, useValue: { usage } },
        { provide: SettingsStore, useValue: { settings } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      BREW_DATA_RATING: 'Bewertung',
      BEAN_SORT_BEAN_AGE: 'Bohnenalter',
      BEAN_AGE: { DAYS_OTHER: '{{count}} Tage', DAYS_ONE: '{{count}} Tag' },
      BEAN_CARD_REMAINING_BREWS_OTHER:
        'Restmenge, reicht für {{count}} Brühungen',
      BEAN_CARD_REMAINING_EMPTY: 'Restmenge: leer',
      BEAN_CARD_REMAINING_GRAMS: 'Restmenge {{grams}} g',
      BEAN_CARD_THAWED: 'Aufgetaut',
      BEAN_CARD_PORTIONS_OTHER: '{{count}} Portionen',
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
    expect(text('.grid')).toContain('Bewertung');
    expect(text('.grid')).toContain('4');
    expect(element().querySelector('.heart')).not.toBeNull();
    expect(element().querySelector('.star')).not.toBeNull();
    expect(text('.grid')).toContain('19 Tage');
    // The words of the bar are said, not shown.
    expect(text('.values')).not.toContain('reicht');
  });

  it('says the card in the order shown, with the rest of the bag in words', async () => {
    await show(stored());

    expect(said()).toBe(
      'Kiambu AA, The Barn, Kenia, Restmenge, reicht für 9 Brühungen, Bewertung 4, Favorit, Bohnenalter 19 Tage',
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

  it('shows self-roasted instead of the roaster, the traits in their own line, and a dash without rating or roast date', async () => {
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
    expect(text('.grid')).toContain('–');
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
    expect(facts.map(([label]) => label)).toEqual([
      'Röstdatum',
      'Brühungen',
      'Zuletzt verwendet',
    ]);
    expect(facts.slice(1).map(([, value]) => value)).toEqual(['4', 'gestern']);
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

  it('offers thawing on a frozen bean and taking back an archived one', async () => {
    await show(stored({ frozenDate: new Date(NOW - DAY).toISOString() }), {
      expanded: true,
    });
    expect(text('app-card-actions')).toContain('Auftauen');

    await show(stored({ finished: true }), { expanded: true });
    expect(text('app-card-actions')).toContain('Zurückholen');
  });

  it('lists the portions of a frozen bag, each opening its own sheet', async () => {
    const frozen = new Date(NOW - DAY).toISOString();
    const portions = ['P1', 'P2'].map((frozenId) =>
      stored({
        frozenDate: frozen,
        frozenId,
        weight: 25,
        config: { uuid: frozenId } as IBean['config'],
      }),
    );
    const opened: string[] = [];
    fixture.componentInstance.portion.subscribe((bean) =>
      opened.push(bean.config.uuid),
    );
    await show(portions[0], { portions, expanded: true });

    expect(sub()).toBe('Gefroren · P1 · 2 Portionen');
    const rows = [...element().querySelectorAll<HTMLButtonElement>('.portion')];
    expect(rows.map((row) => row.textContent?.trim())).toEqual([
      'P1 · 25 g',
      'P2 · 25 g',
    ]);
    expect(element().querySelector('app-card-actions')).toBeNull();
    rows[1].click();
    expect(opened).toEqual(['P2']);
  });
});
