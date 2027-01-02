import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { Bean } from '../../../../classes/bean/bean';
import { BeanListViewParameter } from '../../../../classes/parameter/beanListViewParameter';
import { Settings } from '../../../../classes/settings/settings';
import { BEAN_ACTION } from '../../../../enums/beans/beanAction';
import { IBean } from '../../../../interfaces/bean/iBean';
import { IBeanParameter } from '../../../../interfaces/parameter/iBeanParameter';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { PackOthers } from '../../../../stores/beans/bean-list-rules';
import {
  BeanUsage,
  BeanUsageStore,
} from '../../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { DeepReadonly, toPlainData } from '../../../../stores/core/read-only';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { accessibleName } from '../../../../test-utils/accessible-name';
import { BeanCardComponent, PortionAction } from '../bean-card.component';

const NOW = new Date(2026, 2, 1, 9).getTime();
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
    roast: 'CITY_ROAST',
    bean_roasting_type: 'FILTER',
    note: 'Saftig und klar.',
    ...fields,
  });
  bean.bean_information = [{ country: 'Kenia' } as never];
  bean.config.uuid = fields.config?.uuid ?? 'kiambu';
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

describe('BeanCardComponent', () => {
  const entries = signal<readonly IBean[]>([]);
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
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  /** The line below the name, in compact below the rest. */
  function sub(): string {
    return text('.second app-bean-card-line');
  }
  /** How full the bar of the rest is; undefined without one. */
  function share(): number | undefined {
    const bar = element().querySelector<HTMLElement>(
      'app-bean-rest app-rest-bar',
    );
    return bar ? Number(bar.style.getPropertyValue('--bq-rest')) : undefined;
  }
  /** The signs of the card, each with the word after it. */
  function signs(): string[] {
    return [
      ...element().querySelectorAll('app-bean-card-line app-card-sign'),
    ].map((sign) => {
      const icon = sign.querySelector<HTMLElement & { name: string }>(
        'ion-icon',
      );
      const [word] = sign.parentElement.textContent.trim().split(/\u00a0| /);
      return `${icon.name} ${word}`;
    });
  }
  /** The name of the button of the card, as a screen reader says it. */
  function said(): string {
    return text('button.head .title');
  }
  /** The values of the closed card, or those an open card adds: "label: value". */
  function cells(where: 'closed' | 'open' = 'closed'): string[] {
    const plain = (each: Element | null) =>
      (each?.textContent ?? '').replace(/\u00a0/g, ' ').trim();
    return [
      ...element().querySelectorAll(
        where === 'open'
          ? '.extra .bq-card-value'
          : ['app-bean-quiet-values', 'app-bean-value-groups']
              .map((list) => `${list} dl > div`)
              .join(),
      ),
    ].map(
      (cell) =>
        `${plain(cell.querySelector('dt'))}: ${plain(
          cell.querySelector('dd > span:not(.visually-hidden)') ??
            cell.querySelector('dd'),
        )}`,
    );
  }

  async function show(
    bean: IBean,
    inputs: Record<string, unknown> = {},
  ): Promise<void> {
    fixture.componentRef.setInput('bean', bean);
    fixture.componentRef.setInput('level', 'standard');
    fixture.componentRef.setInput('expanded', false);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    entries.set([]);
    // The last use is named as of now.
    spyOn(Date, 'now').and.returnValue(NOW);
    usage.set(
      new Map([
        ['kiambu', { brews: 4, grams: 72, lastBrewAt: (NOW - DAY) / 1000 }],
      ]),
    );
    settings.set({
      ...toPlainData<ISettings>(new Settings()),
      freeze_coffee_beans: true,
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: BeanStore, useValue: { entries } },
        { provide: BeanUsageStore, useValue: { usage } },
        { provide: SettingsStore, useValue: { settings } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    fixture = TestBed.createComponent(BeanCardComponent);
  });

  it('shows the values as delivered: roaster and category below the name, type and blend in the quiet line, the rest with its age below', async () => {
    await show(stored());

    expect(text('.title .first')).toBe('Kiambu');
    expect(sub()).toBe('The Barn · Filter');
    expect(text('app-card-rating .stars + span')).toBe('4');
    expect(share()).toBe(0.712);
    expect(text('app-bean-rest')).toBe('178 g von 250 g19 Tage alt');
    expect(element().querySelector('.rule')).toBeNull();
    expect(cells()).toEqual([
      `${de.BEAN_DATA_ROAST_NAME_TYPE}: City roast`,
      'Bohnenmischung: Single Origin',
    ]);
  });

  it('names the button short and reads the values as a list after it', async () => {
    await show(stored());

    expect(said()).toBe(
      'Kiambu AA, The Barn, Filter, Rest 178 von 250 Gramm, 19 Tage alt, Favorit',
    );
    expect(
      element().querySelector('app-bean-quiet-values').closest('[aria-hidden]'),
    ).toBeNull();
    expect(
      element()
        .querySelector('app-list-row > .below')
        ?.getAttribute('aria-hidden'),
    ).toBe('true');
    expect(text('app-card-rating .visually-hidden')).toBe(
      `${de.BREW_DATA_RATING} 4 von 5`,
    );
  });

  it('says the card anew when the language of the app changes', async () => {
    await show(stored());
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(said()).toBe(
      'Kiambu AA, The Barn, Filter, Remaining 178 of 250 grams, 19 days old, Favourite',
    );
  });

  it('has the heart in its head, closed and open, which never opens or closes it', async () => {
    let tapped = 0;
    let toggled = 0;
    fixture.componentInstance.favourite.subscribe(() => tapped++);
    fixture.componentInstance.toggled.subscribe(() => toggled++);
    for (const expanded of [false, true]) {
      await show(stored({ favourite: expanded }), { expanded });
      const hearts =
        element().querySelectorAll<HTMLButtonElement>('button.heart');
      expect(hearts.length).toBe(1);
      expect(hearts[0].closest('.marks')).not.toBeNull();
      expect(hearts[0].getAttribute('aria-pressed')).toBe(String(expanded));
      expect(hearts[0].getAttribute('aria-label')).toBe('Favorit, Kiambu AA');
      // Read after the button of the card.
      const head = element().querySelector('button.head');
      expect(
        head.compareDocumentPosition(hearts[0]) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      hearts[0].click();
    }
    expect(tapped).toBe(2);
    expect(toggled).toBe(0);
  });

  it('shares its heart with the other bags of the coffee, the archived ones aside', async () => {
    const shown = stored({ favourite: false, packGroupId: 'kiambu' });
    const other = stored({ favourite: true, packGroupId: 'kiambu' });
    other.config.uuid = 'other';
    const pressed = () =>
      element().querySelector('button.heart').getAttribute('aria-pressed');

    entries.set([shown, other]);
    await show(shown);
    expect(pressed()).toBe('true');
    expect(said()).toContain('Favorit');

    entries.set([shown, { ...other, finished: true }]);
    await show(shown);
    expect(pressed()).toBe('false');
    expect(said()).not.toContain('Favorit');
  });

  it('keeps the mark of a favourite where the card does not act, with no heart to tap', async () => {
    await show(stored(), { withActions: false, expanded: true });
    expect(element().querySelector('button.heart')).toBeNull();
    expect(
      element().querySelector('.marks app-card-favourite-mark'),
    ).not.toBeNull();
  });

  it('has the heart of its first portion on a bag of several', async () => {
    const bag = ['P1', 'P2'].map((uuid) =>
      stored({ favourite: true, config: { ...stored().config, uuid } }),
    );
    await show(bag[0], { portions: bag });

    expect(
      element().querySelector('button.heart').getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('writes the degree of roast in the language of the app', async () => {
    settings.update((each) => ({
      ...each,
      bean_visible_list_view_parameters: {
        ...each.bean_visible_list_view_parameters,
        roast_range: true,
      },
    }));
    await show(stored({ roast_range: 3.5 }), { level: 'detailed' });

    expect(cells()).toContain(`${de.BEAN_DATA_ROAST_NAME}: 3,5 von 5`);
  });

  it('says no favourite for a bean that is none', async () => {
    await show(stored({ favourite: false }));
    expect(element().querySelector('app-card-favourite-mark')).toBeNull();
    expect(said()).not.toContain('Favorit');
  });

  it('marks a nearly empty bag red and shows that a weight was not recorded, without saying it', async () => {
    await show(stored({ weight: 80 }));
    expect(share()).toBe(0.1);
    expect(
      element().querySelector('app-rest-bar').getAttribute('data-tone'),
    ).toBe('low');

    await show(stored({ weight: 0 }));
    expect(share()).toBeUndefined();
    expect(text('app-bean-rest')).toBe('Gewicht nicht erfasst19 Tage alt');
    expect(said()).not.toContain('Gewicht');
  });

  it('shows only the roast category, the blend and the missing weight of a stored bean without other values', async () => {
    await show(
      stored({
        roaster: '',
        weight: 0,
        rating: 0,
        roastingDate: '',
        roast: 'UNKNOWN' as IBean['roast'],
        favourite: false,
      }),
    );

    expect(sub()).toBe('Filter');
    expect(element().querySelector('app-card-rating')).toBeNull();
    expect(text('app-bean-rest')).toBe('Gewicht nicht erfasst');
    expect(cells()).toEqual(['Bohnenmischung: Single Origin']);
  });

  it('puts the state of a bean first, then decaffeinated, and names an archived bean beside its name', async () => {
    await show(
      stored({
        decaffeinated: true,
        frozenDate: new Date(NOW - 40 * DAY).toISOString(),
        unfrozenDate: new Date(NOW - 2 * DAY).toISOString(),
        bean_roast_information: {
          ...new Bean().bean_roast_information,
          bean_uuid: 'green',
        },
        finished: true,
      }),
    );

    expect(sub()).toBe('Aufgetaut · Entkoffeiniert · Selbst geröstet · Filter');
    expect(signs()).toEqual([
      'beanconqueror-iconoven-thaw Aufgetaut',
      'beanconqueror-nodo-flame Selbst',
    ]);
    expect(text('.side')).toBe('Archiviert');
    expect(said()).toMatch(
      /^Kiambu AA, Aufgetaut, Entkoffeiniert, Selbst geröstet, Filter, .+, Archiviert$/,
    );
  });

  it('names a self-roasted bean with its flame where the card shows no roaster', async () => {
    const set = {
      ...toPlainData<IBeanParameter>(new BeanListViewParameter()),
      roaster: false,
    };
    settings.set({ ...settings(), bean_visible_list_view_parameters: set });
    await show(
      stored({
        favourite: false,
        bean_roast_information: {
          ...new Bean().bean_roast_information,
          bean_uuid: 'green',
        },
      }),
    );

    expect(signs()).toEqual(['beanconqueror-nodo-flame Selbst']);
    expect(said()).toMatch(/^Kiambu AA, .*Selbst geröstet/);
    expect(said().match(/Selbst geröstet/g)?.length).toBe(1);
  });

  it('leaves "Archived" beside the name to the head above, and still says it', async () => {
    await show(stored({ finished: true }), { stateInHead: true });

    expect(element().querySelector('.side')).toBeNull();
    expect(said()).toMatch(/, Archiviert$/);
  });

  it('counts the age on when the app comes back the next day', async () => {
    await show(stored());
    (Date.now as jasmine.Spy).and.returnValue(NOW + DAY);
    TestBed.inject(Platform).resume.next();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(text('app-bean-rest .age')).toBe('20 Tage alt');
  });

  it('shows no age for a roast date in the future, on no level', async () => {
    const early = stored({
      roastingDate: new Date(NOW + 2 * DAY).toISOString(),
    });
    await show(early);
    expect(text('app-bean-rest')).toBe('178 g von 250 g');
    expect(said()).not.toContain('Tage');

    await show(early, { level: 'compact' });
    expect(sub()).toBe('');
    expect(said()).not.toContain('Tage');
  });

  it('names the last use as of the day of the clock', async () => {
    (Date.now as jasmine.Spy).and.returnValue(NOW + DAY);
    TestBed.inject(AppClock).tick();
    await show(stored(), { level: 'compact', expanded: true });

    const last = cells('open').find((cell) =>
      cell.startsWith(`${de.LAST_USE}:`),
    );
    expect(last).toBeDefined();
    expect(last).not.toBe(`${de.LAST_USE}: ${de.PREPARATION_LIST_YESTERDAY}`);
  });

  describe('compact', () => {
    it('shows age and rest in one line and a fact of the bean below, without picture, rating or values', async () => {
      await show(stored({ decaffeinated: true }), { level: 'compact' });

      expect(sub()).toBe('Entkoffeiniert');
      expect(text('app-bean-rest .age')).toBe('19 Tage alt');
      expect(text('app-bean-rest .text')).toBe('178 g');
      expect(element().querySelector('.rule')).toBeNull();
      expect(element().querySelector('app-card-rating')).toBeNull();
      expect(cells()).toEqual([]);
      expect(said()).toBe(
        'Kiambu AA, Entkoffeiniert, Rest 178 von 250 Gramm, 19 Tage alt, Favorit',
      );
    });

    it('says nothing of a roast date not recorded, and of an empty bag only that it is empty', async () => {
      await show(stored({ roastingDate: '', weight: 72 }), {
        level: 'compact',
      });

      expect(sub()).toBe('');
      expect(said()).not.toContain('Röstdatum');
      expect(text('app-bean-rest')).toBe('leer');
    });

    it('opens with the rating, four further values, roast date, brews and last use', async () => {
      const actions: string[] = [];
      let more = 0;
      fixture.componentInstance.action.subscribe((role) => actions.push(role));
      fixture.componentInstance.more.subscribe(() => more++);
      await show(stored(), { level: 'compact', expanded: true });

      expect(element().querySelector('app-card-rating')).toBeNull();
      const [rating, ...opened] = cells('open');
      expect(rating).toBe(`${de.BREW_DATA_RATING}: ★ 4`);
      expect(opened.slice(0, 4)).toEqual([
        `${de.BEAN_DATA_ROASTER}: The Barn`,
        `${de.BEAN_DATA_ROAST_NAME_TYPE}: City roast`,
        `${de.BEAN_DATA_ROASTING_TYPE}: Filter`,
        `${de.BEAN_SORT_MIX}: Single Origin`,
      ]);
      expect(opened[4]).toMatch(/^Röstdatum: 10\./);
      expect(opened.slice(5)).toEqual([
        'Brühungen: 4',
        `${de.LAST_USE}: ${de.PREPARATION_LIST_YESTERDAY}`,
      ]);
      const buttons = [
        ...element().querySelectorAll<HTMLButtonElement>(
          'app-card-actions button',
        ),
      ];
      expect(buttons.map((button) => button.textContent?.trim())).toEqual([
        de.DETAIL_ALL,
        de.BEAN_ACTION_REBUY,
        de.BEAN_ACTION_BREW,
        '',
        '',
      ]);
      buttons[2].click();
      buttons[4].click();
      expect(actions).toEqual(['BREW']);
      expect(more).toBe(1);
    });
  });

  it('names roast type and aromas in detailed under their subjects', async () => {
    await show(stored({ aromatics: 'Kirsche', cost: 12 }), {
      level: 'detailed',
    });

    expect(sub()).toBe('The Barn · Filter');
    const labels = cells().map((cell) => cell.split(':')[0]);
    expect(labels).toContain(de.BEAN_DATA_ROAST_NAME_TYPE);
    expect(labels).toContain(de.BEAN_DATA_AROMATICS);
    expect(text('dl.note dd')).toBe('Saftig und klar.');
  });

  it('names the country among the values, not below the name', async () => {
    settings.update((each) => ({
      ...each,
      bean_visible_list_view_parameters: {
        ...each.bean_visible_list_view_parameters,
        country: true,
      },
    }));
    for (const level of ['standard', 'detailed']) {
      await show(stored(), { level });
      expect(sub()).toBe('The Barn · Filter');
      expect(cells()).toContain(`${de.BEAN_DATA_COUNTRY}: Kenia`);
    }
  });

  describe('a frozen bag', () => {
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
        config: { uuid: frozenId, unix_timestamp: at } as IBean['config'],
      }),
    );

    it('counts its portions with their grams, names it frozen with its id and lists the portions opened', async () => {
      const opened: string[] = [];
      fixture.componentInstance.portion.subscribe((bean) =>
        opened.push(bean.config.uuid),
      );
      await show(portions[0], { portions, expanded: true });

      expect(sub()).toBe('Gefroren · The Barn · Filter');
      expect(text('app-bean-rest .text')).toBe('50 g in 2 Portionen');
      expect(signs()).toEqual(
        Array.from(
          { length: 3 },
          () => 'beanconqueror-nodo-snowflake Gefroren',
        ),
      );
      expect(said()).toContain('50 Gramm in 2 Portionen');
      expect(cells('open')).toContain(
        jasmine.stringMatching(/^Eingefroren am: \d+\. /),
      );
      const rows = [
        ...element().querySelectorAll<HTMLButtonElement>(
          'app-bean-pack-rows .open',
        ),
      ];
      expect(
        rows.map((row) =>
          row
            .querySelector('.shown')
            .textContent?.replace(/\u00a0/g, ' ')
            .replace(/\s+/g, ' ')
            .trim(),
        ),
      ).toEqual(['Portion 1P2Gefroren · 25 g', 'Portion 2P1Gefroren · 25 g']);
      expect(
        rows.map((row) => accessibleName(row).replace(/\u00a0/g, ' ')),
      ).toEqual([
        `Portion 1, 25 g, ${de.BEAN_DATA_FROZEN_ID} P2`,
        `Portion 2, 25 g, ${de.BEAN_DATA_FROZEN_ID} P1`,
      ]);
      expect(cells()).toContain(`${de.BEAN_SORT_MIX}: Single Origin`);
      rows[1].click();
      expect(opened).toEqual(['P1']);
    });

    /** The quiet line of each portion row, and what the row is described by. */
    function portionNotes(): { shown: string; describedBy: boolean }[] {
      return [...element().querySelectorAll('app-bean-pack-rows li')].map(
        (row) => {
          const note = row.querySelector('.description');
          return {
            shown: (note?.textContent ?? '').replace(/\u00a0/g, ' ').trim(),
            describedBy:
              !!note &&
              row.querySelector('.open')?.getAttribute('aria-describedby') ===
                note.id,
          };
        },
      );
    }
    function bag(count: number, fields: (index: number) => Partial<IBean>) {
      return Array.from({ length: count }, (_, index) =>
        stored({
          frozenDate: frozen,
          frozenId: `M${index + 1}`,
          weight: 25,
          ...fields(index),
          config: {
            uuid: `M${index + 1}`,
            unix_timestamp: 10 + index,
          },
        }),
      );
    }
    function chooseForList(fields: Partial<IBeanParameter>): void {
      const set = toPlainData<IBeanParameter>(new BeanListViewParameter());
      settings.update((each) => ({
        ...each,
        bean_visible_list_view_parameters: { ...set, ...fields },
      }));
    }

    it('names what is left of all portions as the weight of the bag', async () => {
      // Off the card in standard, the rest is one of the values it adds open.
      chooseForList({ weight: false });
      settings.update((each) => ({
        ...each,
        bean_card_view: { detailed: ['weight'] },
      }));
      const six = bag(6, () => ({}));
      usage.set(
        new Map([
          ['M1', { brews: 1, grams: 13, lastBrewAt: (NOW - DAY) / 1000 }],
        ]),
      );
      await show(six[0], { portions: six, expanded: true });

      expect(
        cells('open').filter((cell) =>
          cell.startsWith(`${de.BEAN_SORT_WEIGHT_REMAINING}:`),
        ),
      ).toEqual([`${de.BEAN_SORT_WEIGHT_REMAINING}: 137 g von 150 g`]);
    });

    it('shows a value once where all portions share it, an open date by its day', async () => {
      chooseForList({ cost: true, openDate: true });
      const two = bag(2, (index) => ({
        cost: 2.5,
        // The same day in the morning and late in the evening.
        openDate: new Date(2026, 1, 25, index === 0 ? 8 : 22).toISOString(),
      }));
      await show(two[0], { portions: two, expanded: true });

      const shown = [...cells(), ...cells('open')];
      expect(shown).toContain(`${de.BEAN_DATA_COST}: 5,00 € (100,00 €/kg)`);
      const open = shown.filter((cell) =>
        cell.startsWith(`${de.BEAN_DATA_OPEN_DATE}:`),
      );
      expect(open.length).toBe(1);
      expect(open[0]).toMatch(/: 25\. \S/);
      expect(portionNotes()).toEqual([
        { shown: '', describedBy: false },
        { shown: '', describedBy: false },
      ]);
    });

    it('names in each row with their names the chosen values its portions hold differently, and leaves them off the card', async () => {
      chooseForList({ cost: true, openDate: true, rating: true });
      const two = bag(2, (index) => ({
        cost: index === 0 ? 2.5 : ('3,5' as never),
        rating: index === 0 ? 4 : 3,
        // Late on one day, and just after midnight on the next.
        openDate:
          index === 0
            ? new Date(2026, 1, 25, 23, 30).toISOString()
            : new Date(2026, 1, 26, 0, 30).toISOString(),
      }));
      usage.set(
        new Map([
          ['M1', { brews: 2, grams: 18, lastBrewAt: (NOW - DAY) / 1000 }],
        ]),
      );
      await show(two[0], { portions: two, expanded: true });

      const shown = [...cells(), ...cells('open')];
      // The cost of the bag is the sum; the rating and open date show per portion only.
      expect(shown).toContain(`${de.BEAN_DATA_COST}: 6,00 € (120,00 €/kg)`);
      expect(
        shown.some((cell) => cell.startsWith(`${de.BEAN_DATA_OPEN_DATE}:`)),
      ).toBeFalse();
      expect(element().querySelector('app-card-rating')).toBeNull();
      // The brews of the bag stand once on the card, those of a portion in its row.
      expect(shown).toContain(`${de.BEAN_CARD_BREWS}: 2`);
      const notes = portionNotes();
      expect(notes.map((note) => note.describedBy)).toEqual([true, true]);
      // Rating, open date (its own day each) and cost, each with its name.
      expect(notes[0].shown).toMatch(
        new RegExp(
          `^${de.BREW_DATA_RATING}: ★ 4 · ${de.BEAN_DATA_OPEN_DATE}: 25\\. \\S+ · ${de.BEAN_DATA_COST}: 2,50 € · ${de.BEAN_CARD_BREWS}: 2 · ${de.LAST_USE}: ${de.PREPARATION_LIST_YESTERDAY}$`,
        ),
      );
      expect(notes[1].shown).toMatch(
        new RegExp(
          `^${de.BREW_DATA_RATING}: ★ 3 · ${de.BEAN_DATA_OPEN_DATE}: 26\\. \\S+ · ${de.BEAN_DATA_COST}: 3,50 €$`,
        ),
      );
    });

    it('names in a row only the brews of its portion where the differing values are not chosen for the list', async () => {
      chooseForList({ cost: false, openDate: false });
      // Nor added open by the detailed view, which would place them on the card.
      settings.update((each) => ({
        ...each,
        bean_card_view: { detailed: [] },
      }));
      const two = bag(2, (index) => ({
        cost: index === 0 ? 2.5 : 3.5,
        openDate: index === 0 ? new Date(NOW - 3 * DAY).toISOString() : '',
      }));
      usage.set(
        new Map([
          ['M1', { brews: 2, grams: 18, lastBrewAt: (NOW - DAY) / 1000 }],
        ]),
      );
      await show(two[0], { portions: two, expanded: true });

      // Only its own brews: the portion that was brewed with names them.
      expect(portionNotes()).toEqual([
        {
          shown: `${de.BEAN_CARD_BREWS}: 2 · ${de.LAST_USE}: ${de.PREPARATION_LIST_YESTERDAY}`,
          describedBy: true,
        },
        { shown: '', describedBy: false },
      ]);
    });

    it('lists five portions in full and folds a sixth behind "All portions"', async () => {
      const five = bag(5, () => ({}));
      await show(five[0], { portions: five, expanded: true });
      expect(
        element().querySelectorAll('app-bean-pack-rows .open').length,
      ).toBe(5);
      expect(element().querySelector('app-more-row')).toBeNull();

      const six = bag(6, () => ({}));
      await show(six[0], { portions: six, expanded: true });
      expect(
        element().querySelectorAll('app-bean-pack-rows .open').length,
      ).toBe(5);
      const toggle = () =>
        element().querySelector<HTMLButtonElement>('app-more-row button');
      expect(text('app-more-row button')).toBe(
        `${de.BEAN_CARD_PORTIONS_ALL} · 6`,
      );
      expect(toggle()?.getAttribute('aria-expanded')).toBe('false');
      expect(toggle()?.getAttribute('aria-controls')).toBe(
        element().querySelector('app-bean-pack-rows ul')?.id ?? 'none',
      );

      toggle()?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((done) => requestAnimationFrame(done));

      const rows = element().querySelectorAll<HTMLButtonElement>(
        'app-bean-pack-rows .open',
      );
      expect(rows.length).toBe(6);
      // The first portion it added has the focus; the name stays, the state changes.
      expect(document.activeElement).toBe(rows[5]);
      expect(text('app-more-row button')).toBe(
        `${de.BEAN_CARD_PORTIONS_ALL} · 6`,
      );
      expect(toggle()?.getAttribute('aria-expanded')).toBe('true');

      toggle()?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(
        element().querySelectorAll('app-bean-pack-rows .open').length,
      ).toBe(5);
      expect(toggle()?.getAttribute('aria-expanded')).toBe('false');
    });

    it('folds the long list again once the card closes and opens', async () => {
      const six = bag(6, () => ({}));
      await show(six[0], { portions: six, expanded: true });
      element()
        .querySelector<HTMLButtonElement>('app-more-row button')
        ?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(
        element().querySelectorAll('app-bean-pack-rows .open').length,
      ).toBe(6);

      fixture.componentRef.setInput('expanded', false);
      fixture.detectChanges();
      fixture.componentRef.setInput('expanded', true);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(
        element().querySelectorAll('app-bean-pack-rows .open').length,
      ).toBe(5);
    });

    it('names in each row what its brews left of the portion', async () => {
      usage.set(new Map([['P1', { brews: 1, grams: 10, lastBrewAt: 0 }]]));
      await show(portions[0], { portions, expanded: true });

      expect(text('app-bean-rest .text')).toBe('40 g in 2 Portionen');
      expect(
        [
          ...element().querySelectorAll(
            'app-bean-pack-rows app-bean-card-line',
          ),
        ].map((row) => row.textContent?.replace(/\u00a0/g, ' ').trim()),
      ).toEqual(['Gefroren · 25 g', 'Gefroren · 15 g']);
    });

    /** The words of the key after each row. */
    const keys = () =>
      [...element().querySelectorAll('app-bean-pack-rows .key')].map((key) =>
        key.textContent.trim(),
      );

    it('thaws a frozen portion with the key after its row', async () => {
      const asked: string[] = [];
      fixture.componentInstance.portionAction.subscribe(({ portion, role }) =>
        asked.push(`${role} ${portion.config.uuid}`),
      );
      await show(portions[0], { portions, expanded: true });

      const thaws = [
        ...element().querySelectorAll<HTMLButtonElement>(
          'app-bean-pack-rows .key',
        ),
      ];
      expect(keys()).toEqual([de.BEAN_ACTION_THAW, de.BEAN_ACTION_THAW]);
      expect(thaws.map((thaw) => thaw.getAttribute('aria-label'))).toEqual([
        `${de.BEAN_ACTION_THAW}, Portion 1, P2`,
        `${de.BEAN_ACTION_THAW}, Portion 2, P1`,
      ]);
      // The row first, then its key.
      expect(thaws[0].previousElementSibling?.classList).toContain('open');
      thaws[1].click();
      expect(asked).toEqual(['UNFREEZE P1']);
    });

    it('sums thawed portions, says they are thawed and brews with each', async () => {
      const thawedAt = new Date(NOW).toISOString();
      const thawed = portions.map((portion) => ({
        ...portion,
        unfrozenDate: thawedAt,
      }));
      await show(thawed[0], { portions: thawed, expanded: true });

      expect(sub()).toBe('Aufgetaut · The Barn · Filter');
      expect(text('app-bean-rest .text')).toBe('50 g in 2 Portionen');
      expect(text('.thawed-on')).toMatch(/^Aufgetaut · \S/);
      expect(keys()).toEqual([de.BEAN_ACTION_BREW, de.BEAN_ACTION_BREW]);
    });

    it('takes archived portions back, never brews with them', async () => {
      const archived = portions.map((portion) => ({
        ...portion,
        finished: true,
      }));
      await show(archived[0], { portions: archived, expanded: true });

      expect(text('app-bean-rest .text')).toBe('2 Portionen');
      expect(element().querySelector('app-rest-bar')).toBeNull();
      expect(keys()).toEqual([de.BEANS_UNARCHIVE, de.BEANS_UNARCHIVE]);
    });

    it('works out the rows of its portions only once it is open', async () => {
      const texts = spyOn(
        TestBed.inject(TranslateService),
        'instant',
      ).and.callThrough();
      const rows = () =>
        texts.calls.allArgs().filter(([key]) => key === 'BEAN_CARD_PORTION');
      await show(portions[0], { portions });
      expect(texts).toHaveBeenCalled();
      expect(rows().length).toBe(0);

      await show(portions[0], { portions, expanded: true });
      expect(rows().length).toBe(2);
    });

    it('numbers the portions as their whole bag does, thawed ones too', async () => {
      // P0 was thawed and counts first; the list holds P2 before P1.
      await show(portions[0], {
        portions,
        expanded: true,
        portionNumbers: new Map([
          ['P0', 1],
          ['P2', 2],
          ['P1', 3],
        ]),
      });

      expect(
        [...element().querySelectorAll('app-bean-pack-rows .open')].map(
          (row) => accessibleName(row).split(',')[0],
        ),
      ).toEqual(['Portion 2', 'Portion 3']);
    });

    it('offers thawing on a frozen bean, which ages no more, and taking back an archived one', async () => {
      await show(stored({ frozenDate: frozen }), { expanded: true });
      expect(text('app-bean-rest')).toBe(
        '178 g von 250 g18 Tage alt · pausiert',
      );
      expect(signs()).toEqual(['beanconqueror-nodo-snowflake Gefroren']);
      expect(share()).toBe(0.712);
      expect(text('app-card-actions')).toContain(de.BEAN_ACTION_THAW);

      await show(stored({ finished: true }), { expanded: true });
      expect(text('app-card-actions')).toContain(de.BEANS_UNARCHIVE);
      // Archived on the day of its last brew, not frozen: no pause.
      expect(text('app-bean-rest')).toBe('18 Tage alt');
    });

    it('names a bean frozen on its own in compact by its id, opened with the day frozen and its paused age', async () => {
      await show(stored({ frozenDate: frozen, frozenId: 'g6h3j0' }), {
        level: 'compact',
        expanded: true,
      });

      expect(text('app-bean-rest')).toBe('178 gGefroren · g6h3j0');
      // After the further values the card shows: frozen on and the age.
      expect(cells('open').slice(-4, -2)).toEqual([
        jasmine.stringMatching(/^Eingefroren am: \d+\. /),
        'Bohnenalter: 18 Tage alt · pausiert',
      ]);
    });

    it('calls a bean frozen whole and brewed empty an empty bag', async () => {
      usage.set(new Map([['kiambu', { brews: 9, grams: 250, lastBrewAt: 1 }]]));
      await show(stored({ frozenDate: frozen }));
      expect(text('app-bean-rest .text')).toBe('0 g von 250 g · leer');
    });
  });

  it('beside the details says how it opens only on the card they show, and leaves out the way to them', async () => {
    const head = () => element().querySelector('button.head');
    await show(stored({}), { current: false });
    expect(head().getAttribute('aria-current')).toBeNull();
    // A tap chooses it, so nothing promises that it opens.
    expect(head().getAttribute('aria-expanded')).toBeNull();

    fixture.componentRef.setInput('current', true);
    await fixture.whenStable();
    expect(head().getAttribute('aria-current')).toBe('true');
    expect(head().getAttribute('aria-expanded')).toBe('false');
    expect(element().querySelector('ion-icon.chevron')).not.toBeNull();

    fixture.componentRef.setInput('expanded', true);
    await fixture.whenStable();
    expect(head().getAttribute('aria-expanded')).toBe('true');
    expect(text('app-card-actions')).toContain(de.BEAN_ACTION_BREW);
    expect(text('app-card-actions')).not.toContain(de.DETAIL_ALL);

    fixture.componentRef.setInput('current', undefined);
    await fixture.whenStable();
    expect(text('app-card-actions')).toContain(de.DETAIL_ALL);
  });

  it('shows only the values chosen for the card, in the order of the card', async () => {
    const set = toPlainData<IBeanParameter>(new BeanListViewParameter());
    settings.update((each) => ({
      ...each,
      bean_visible_list_view_parameters: {
        ...set,
        roaster: false,
        weight: false,
        rating: false,
        roastingDate: false,
        roast: false,
        bean_roasting_type: false,
        beanMix: false,
        cost: false,
        aromatics: true,
        buyDate: true,
      },
    }));
    await show(
      stored({ aromatics: 'Kirsche', buyDate: '2026-02-10T10:00:00.000Z' }),
    );

    expect(sub()).toBe('');
    expect(element().querySelector('app-bean-rest')).toBeNull();
    expect(cells().map((cell) => cell.split(':')[0])).toEqual([
      de.BEAN_DATA_BUY_DATE,
      de.BEAN_DATA_AROMATICS,
    ]);
    expect(said()).toBe('Kiambu AA, Favorit');
  });

  describe('for several bags of one coffee', () => {
    let locale: string;
    beforeEach(() => {
      locale = moment.locale();
      moment.locale('de');
    });
    afterEach(() => moment.locale(locale));

    const roasted = (daysAgo: number) =>
      new Date(NOW - daysAgo * DAY).toISOString();
    const bag = (uuid: string, fields: Partial<IBean> = {}) =>
      stored({
        config: { uuid } as never,
        packGroupId: 'kiambu',
        roastingDate: roasted(19),
        ...fields,
      });
    const opened = bag('kiambu');
    const full = bag('full', { roastingDate: roasted(5) });

    async function showPacks(
      beans: readonly IBean[],
      inputs: Record<string, unknown> = {},
      total = { packs: beans.length, portions: 0 },
    ): Promise<void> {
      await show(beans[0], {
        packs: { group: 'kiambu', beans, total },
        ...inputs,
      });
    }
    const clean = (each: Element) =>
      each.textContent
        .replace(/\u00a0/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const all = (selector: string) =>
      [...element().querySelectorAll(selector)].map(clean);
    const actions = () =>
      [
        ...element().querySelectorAll<HTMLElement>('app-bean-pack-rows .key'),
      ].map(
        (key) =>
          `${clean(key)}${key.classList.contains('bq-outline-pill-main') ? ' red' : ''}`,
      );

    it('counts them with their sum, and shows rest and age of the first', async () => {
      await showPacks([opened, full]);

      expect(text('.packs')).toBe('2 Packungen · 428 g');
      expect(text('app-bean-rest')).toBe(
        '178 g von 250 g · angebrochen19 Tage alt',
      );
      expect(said()).toBe(
        'Kiambu AA, The Barn, Filter, 2 Packungen, zusammen 428 Gramm, angebrochen, Rest 178 von 250 Gramm, 19 Tage alt, Favorit',
      );
      expect(element().querySelector('.stacked')).not.toBeNull();
    });

    it('names how many a filter left, without a sum', async () => {
      await showPacks([opened, full], {}, { packs: 3, portions: 1 });
      expect(text('.packs')).toBe('2 von 3 Packungen · 0 von 1 Portion');
    });

    it('has no sum where a weight is missing, and none in the archive', async () => {
      await showPacks([opened, bag('b', { weight: null })]);
      expect(text('.packs')).toBe('2 Packungen');

      await showPacks([
        bag('a', { finished: true }),
        bag('b', { finished: true }),
      ]);
      expect(text('.packs')).toBe('2 Packungen');
      expect(share()).toBeUndefined();
    });

    it('warns of a nearly empty bag only when no other has coffee left', async () => {
      usage.set(
        new Map([
          ['kiambu', { brews: 12, grams: 220, lastBrewAt: 1 }],
          ['empty', { brews: 14, grams: 250, lastBrewAt: 1 }],
        ]),
      );
      const tone = () =>
        element()
          .querySelector('app-bean-rest app-rest-bar')
          .getAttribute('data-tone');

      await showPacks([opened, full]);
      expect([tone(), text('app-bean-rest')]).toEqual([
        'plain',
        '30 g von 250 g · angebrochen19 Tage alt',
      ]);
      await showPacks([opened, bag('b', { weight: 0 })]);
      expect(tone()).toBe('plain');
      await showPacks([opened, bag('empty')]);
      expect([tone(), text('app-bean-rest')]).toEqual([
        'low',
        '30 g von 250 g · fast leer19 Tage alt',
      ]);
    });

    it('lists each with age, rest, brews and what it holds differently, and brews in red with the first', async () => {
      await showPacks(
        [
          opened,
          bag('thawed', {
            roastingDate: '',
            buyDate: '2026-02-02T10:00:00.000Z',
            frozenDate: roasted(9),
            unfrozenDate: roasted(2),
            frozenId: 'A3F9K2',
            bean_roasting_type: 'ESPRESSO' as never,
            cost: 12,
          }),
          bag('undated', { roastingDate: null, decaffeinated: true }),
        ],
        { expanded: true },
      );

      expect(sub()).toBe('The Barn');
      expect(all('app-bean-pack-rows .first')).toEqual([
        'Geröstet 10. Feb.19 Tage alt',
        'Gekauft 2. Feb.',
        'ohne Röstdatum',
      ]);
      expect(all('app-bean-pack-rows app-bean-card-line')).toEqual([
        '178 g von 250 g · angebrochen',
        'Aufgetaut · A3F9K2 · 250 g · voll · Röstkategorie: Espresso',
        '250 g · voll · Entkoffeiniert · Röstkategorie: Filter',
      ]);
      expect(all('app-bean-pack-rows .description')).toEqual([
        '4 Brühungen · zuletzt 28. Feb. · Röstkategorie: Filter',
      ]);
      expect(actions()).toEqual(['Brühen red', 'Brühen', 'Brühen']);
      const row = element().querySelector('app-bean-pack-rows li');
      expect(
        [...row.querySelectorAll('button')].map((button) =>
          (button.getAttribute('aria-label') ?? accessibleName(button)).replace(
            /\u00a0/g,
            ' ',
          ),
        ),
      ).toEqual([
        'Geröstet 10. Februar, 19 Tage alt, 178 von 250 Gramm, angebrochen',
        'Brühen, Geröstet 10. Februar',
      ]);
      expect(cells('open').some((cell) => cell.startsWith(de.LAST_USE))).toBe(
        false,
      );
    });

    it('says grams and days of a row in words', async () => {
      await showPacks([opened, full], { expanded: true });

      const [first, second] = element().querySelectorAll(
        'app-bean-pack-rows .open',
      );
      const described = element().querySelector(
        `[id="${first.getAttribute('aria-describedby')}"]`,
      );
      expect(clean(described)).toBe('4 Brühungen, zuletzt 28. Februar');
      expect(accessibleName(second).replace(/\u00a0/g, ' ')).toBe(
        'Geröstet 24. Februar, 5 Tage alt, 250 Gramm, voll',
      );
    });

    it('says how far the first is used also without its weight, which stays unsaid', async () => {
      const unweighed = bag('kiambu', { weight: null });
      for (const level of ['compact', 'standard']) {
        await showPacks([unweighed, full], { level });
        expect(said())
          .withContext(level)
          .toContain(', 2 Packungen, angebrochen, 19 Tage alt');
      }
    });

    it('keeps container and note of the freezer in the row of a thawed bag, of a portion also its day', async () => {
      const kept = {
        frozenDate: roasted(9),
        unfrozenDate: roasted(2),
        frozenStorageType: 'TUBE' as never,
        frozenNote: 'Ganz unten',
      };
      const thawed = bag('kiambu', { ...kept, frozenGroupId: 'split' });
      await showPacks([thawed, bag('full', kept)], { expanded: true });

      expect(all('app-bean-pack-rows .description')).toEqual([
        '4 Brühungen · zuletzt 28. Feb. · Auftaudatum: 27. Feb. · Behälter für das Einfrieren: Rohr · Notizen zum Einfrieren: Ganz unten',
      ]);
      expect(all('app-bean-pack-rows app-bean-card-line')[1]).toBe(
        'Aufgetaut · 250 g · voll · Behälter für das Einfrieren: Rohr · Notizen zum Einfrieren: Ganz unten',
      );

      await showPacks([thawed, full], { expanded: true, level: 'compact' });
      expect(all('app-bean-pack-rows .description')[0]).not.toContain(
        'Auftaudatum',
      );
    });

    it('archives an empty bag from its row, and buying again turns red once all are empty', async () => {
      usage.set(
        new Map([
          ['kiambu', { brews: 14, grams: 250, lastBrewAt: 1 }],
          ['full', { brews: 14, grams: 250, lastBrewAt: 1 }],
        ]),
      );
      const acted: PortionAction[] = [];
      fixture.componentInstance.portionAction.subscribe((one) =>
        acted.push(one),
      );
      await showPacks([opened, full], { expanded: true });

      expect(text('.packs')).toBe('2 Packungen · leer');
      expect(actions()).toEqual(['Archivieren', 'Archivieren']);
      expect(text('app-card-actions .bq-primary')).toBe('Nachkaufen');
      element()
        .querySelectorAll<HTMLElement>('app-bean-pack-rows .key')[1]
        .click();
      expect(acted).toEqual([
        { portion: full, role: BEAN_ACTION.BEANS_CONSUMED },
      ]);
    });

    it('takes an archived bag back from its row', async () => {
      const acted: string[] = [];
      fixture.componentInstance.portionAction.subscribe(({ role }) =>
        acted.push(role),
      );
      await showPacks(
        [bag('a', { finished: true }), bag('b', { finished: true })],
        { expanded: true },
      );

      expect(actions()).toEqual(['Zurückholen', 'Zurückholen']);
      element().querySelector<HTMLElement>('app-bean-pack-rows .key').click();
      expect(acted).toEqual([BEAN_ACTION.UNARCHIVE]);
    });

    describe('leading to their page', () => {
      const others = (fields: Partial<PackOthers> = {}): PackOthers => ({
        bags: 2,
        archived: 0,
        past: 0,
        frozen: [],
        ...fields,
      });
      const ice = ['i1', 'i2'].map((uuid) =>
        bag(uuid, {
          weight: 80,
          frozenGroupId: 'split',
          frozenDate: roasted(3),
        }),
      );
      const seven = Array.from({ length: 7 }, (_, index) =>
        bag(`bag${index}`, { roastingDate: roasted(30 - index) }),
      );
      const ways = () => all('app-bean-pack-ways .words');
      const showWays = (
        beans: readonly IBean[],
        counted: PackOthers,
        inputs: Record<string, unknown> = {},
      ) =>
        show(beans[0], {
          packs: {
            group: 'kiambu',
            beans,
            total: { packs: beans.length, portions: 0 },
            others: counted,
          },
          expanded: true,
          ...inputs,
        });
      const archive = (shown: boolean) =>
        settings.update((each) => ({ ...each, show_archived_beans: shown }));

      it('lists five of them at most and leads to all', async () => {
        archive(true);
        await showWays(seven, others({ bags: 9, archived: 2, past: 2 }));

        expect(actions().length).toBe(5);
        expect(ways()).toEqual([
          'Alle Packungen · 9',
          '2 frühere Packungen im Archiv',
        ]);

        archive(false);
        await fixture.whenStable();
        expect(ways()).toEqual(['Alle Packungen · 7']);
      });

      it('keeps the row of the bag just bought among the five', async () => {
        await showWays(seven, others({ bags: 7 }), { kept: 'bag6' });
        expect(
          [...element().querySelectorAll('app-bean-pack-rows .open')].map(
            ({ id }) => id,
          ),
        ).toEqual(
          ['bag0', 'bag1', 'bag2', 'bag3', 'bag6'].map((id) => `portion-${id}`),
        );
      });

      it('leads to the frozen and to the earlier bags, and to all with a key', async () => {
        archive(true);
        const asked: unknown[] = [];
        fixture.componentInstance.allPacks.subscribe((part) =>
          asked.push(part),
        );
        fixture.componentInstance.action.subscribe((role) => asked.push(role));
        await showWays(
          [opened, full],
          others({ bags: 4, archived: 1, past: 1, frozen: ice }),
        );

        expect(ways()).toEqual([
          '1 Packung gefroren · 160 g in 2 Portionen',
          '1 frühere Packung im Archiv',
        ]);
        const rows = element().querySelectorAll<HTMLElement>(
          'app-bean-pack-ways button',
        );
        expect(accessibleName(rows[0])).toBe(
          '1 Packung gefroren, 160 Gramm in 2 Portionen',
        );
        rows.forEach((row) => row.click());
        [...element().querySelectorAll<HTMLElement>('app-card-actions button')]
          .find((key) => clean(key) === de.DETAIL_ALL)
          .click();
        expect(asked).toEqual(['frozen', 'archive', 'PACKS']);
      });

      it('leaves the rows out in the archive, and the key beside the details', async () => {
        archive(true);
        await showWays(
          [bag('a', { finished: true }), bag('b', { finished: true })],
          others({ bags: 3, archived: 2, past: 2, frozen: ice }),
          { current: true },
        );
        expect(ways()).toEqual([]);
        expect(text('app-card-actions')).not.toContain(de.DETAIL_ALL);
      });
    });

    it('keeps one line with the number of bags below it in compact', async () => {
      await showPacks([opened, full], { level: 'compact' });

      expect(text('app-bean-rest')).toBe('178 g19 Tage alt');
      expect(text('.packs')).toBe('2 Packungen · 428 g');
    });
  });
});
