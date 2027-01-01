import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { Bean } from '../../../../classes/bean/bean';
import { BeanListViewParameter } from '../../../../classes/parameter/beanListViewParameter';
import { Settings } from '../../../../classes/settings/settings';
import { IBean } from '../../../../interfaces/bean/iBean';
import { IBeanParameter } from '../../../../interfaces/parameter/iBeanParameter';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import {
  BeanUsage,
  BeanUsageStore,
} from '../../../../stores/beans/bean-usage.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { DeepReadonly, toPlainData } from '../../../../stores/core/read-only';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BeanCardComponent } from '../bean-card.component';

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
  /** The line below the name as shown, in its long forms. */
  function sub(): string {
    return [...element().querySelectorAll('.sub .part')]
      .map((part) => (part.querySelector('.long') ?? part).textContent)
      .join(' · ');
  }
  /** How full the bar of the rest is; undefined without one. */
  function share(): number | undefined {
    const bar = element().querySelector<HTMLElement>(
      'app-bean-rest app-rest-bar',
    );
    return bar ? Number(bar.style.getPropertyValue('--bq-rest')) : undefined;
  }
  /** The signs in the line below the name, each with the word after it. */
  function signs(): string[] {
    return [...element().querySelectorAll('.sub app-card-sign')].map((sign) => {
      const icon = sign.querySelector<HTMLElement & { name: string }>(
        'ion-icon',
      );
      const word =
        sign.parentElement.querySelector('.piece, .long').textContent ?? '';
      return `${icon.name} ${word.trim()}`;
    });
  }
  /** The name of the button of the card, as a screen reader says it. */
  function said(): string {
    return text('button.head .title');
  }
  /** The cells closed, or those an open card adds: "label: value". */
  function cells(selector = '.values'): string[] {
    return [...element().querySelectorAll(`${selector} .bq-card-value`)].map(
      (cell) =>
        `${cell.querySelector('dt')?.textContent}: ${(
          cell.querySelector('dd > span')?.textContent ?? ''
        ).replace(/\u00a0/g, ' ')}`,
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
        { provide: BeanUsageStore, useValue: { usage } },
        { provide: SettingsStore, useValue: { settings } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    fixture = TestBed.createComponent(BeanCardComponent);
  });

  it('shows the values as delivered: roaster and roast type below the name, rating and heart in the head, the rest below it, age, category, blend and cost as cells', async () => {
    await show(stored());

    expect(text('.title .first')).toBe('Kiambu');
    expect(sub()).toBe('The Barn · City roast');
    expect(text('.marks app-card-rating [aria-hidden]')).toBe('★ 4');
    expect(share()).toBe(0.712);
    expect(text('app-bean-rest')).toBe('178 g von 250 g');
    expect(element().querySelector('app-bean-rest.low')).toBeNull();
    expect(element().querySelector('.rule')).not.toBeNull();
    expect(cells()).toEqual([
      'Bohnenalter: 19 Tage',
      `${de.BEAN_DATA_ROASTING_TYPE}: Filter`,
      'Bohnenmischung: Single Origin',
    ]);
  });

  it('shows a picture only for a bean with a photo, so the name starts at the edge', async () => {
    await show(stored());
    expect(element().querySelector('app-thumb')).toBeNull();

    await show(stored({ attachments: ['beans/kiambu.jpg'] }));
    expect(element().querySelector('app-thumb')).not.toBeNull();
  });

  it('names the button short and reads the values as a list after it', async () => {
    await show(stored());

    expect(said()).toBe(
      'Kiambu AA, The Barn, City roast, Favorit, Rest 178 von 250 Gramm',
    );
    expect(
      element()
        .querySelector('app-list-row > .values')
        ?.getAttribute('aria-hidden'),
    ).toBeNull();
    expect(
      element()
        .querySelector('app-list-row > .below')
        ?.getAttribute('aria-hidden'),
    ).toBe('true');
    expect(text('.marks app-card-rating .visually-hidden')).toBe(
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
      'Kiambu AA, The Barn, City roast, Favourite, Remaining 178 of 250 grams',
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

  it('keeps the mark of a favourite where the card does not act, with no heart to tap', async () => {
    await show(stored(), { withActions: false, expanded: true });
    expect(element().querySelector('button.heart')).toBeNull();
    expect(
      element().querySelector('.marks app-card-favourite-mark'),
    ).not.toBeNull();
  });

  it('has only the mark on a bag of several portions, whose heart would be that of one of them', async () => {
    const bag = ['P1', 'P2'].map((uuid) =>
      stored({ favourite: true, config: { ...stored().config, uuid } }),
    );
    await show(bag[0], { portions: bag });

    expect(element().querySelector('button.heart')).toBeNull();
    expect(
      element().querySelector('.marks app-card-favourite-mark'),
    ).not.toBeNull();
  });

  it('keeps the columns of the values where a bean has no roast date', async () => {
    const column = () =>
      getComputedStyle(
        element().querySelector('.values [data-key=bean_roasting_type]'),
      ).gridColumnStart;
    await show(stored());
    expect(column()).toBe('2');

    await show(stored({ roastingDate: '' }));
    expect(element().querySelector('[data-key=roastingDate]')).toBeNull();
    expect(column()).toBe('2');

    // Neither do values that stand below the name on other cards.
    await show(stored({ roaster: '', roast: 'UNKNOWN' as IBean['roast'] }));
    expect(sub()).toBe('');
    expect(column()).toBe('2');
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

    expect(cells()).toContain(`${de.BEAN_DATA_ROAST_NAME}: 3,5`);
  });

  it('says no favourite for a bean that is none', async () => {
    await show(stored({ favourite: false }));
    expect(element().querySelector('app-card-favourite-mark')).toBeNull();
    expect(said()).not.toContain('Favorit');
  });

  it('marks a nearly empty bag red, calls an empty one empty and says nothing of a weight not recorded', async () => {
    await show(stored({ weight: 80 }));
    expect(share()).toBe(0.1);
    expect(element().querySelector('app-bean-rest.low')).not.toBeNull();

    await show(stored({ weight: 72 }));
    expect(share()).toBe(0);
    expect(text('app-bean-rest')).toBe('leer · Beutel 72 g');
    expect(said()).toContain('Rest leer, Beutel 72 Gramm');

    await show(stored({ weight: 0 }));
    expect(share()).toBeUndefined();
    expect(element().querySelector('app-bean-rest')).toBeNull();
    expect(said()).not.toContain('Gewicht');
  });

  it('shows only the roast category and blend of a stored bean without other values', async () => {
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

    expect(sub()).toBe('');
    expect(element().querySelector('app-card-rating')).toBeNull();
    expect(element().querySelector('app-bean-rest')).toBeNull();
    expect(cells()).toEqual([
      `${de.BEAN_DATA_ROASTING_TYPE}: Filter`,
      'Bohnenmischung: Single Origin',
    ]);
  });

  it('puts the facts of a bean first, decaffeinated with a short form, and names an archived bean beside its name', async () => {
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

    expect(sub()).toBe(
      'Aufgetaut · Entkoffeiniert · Selbst geröstet · City roast',
    );
    expect(signs()).toEqual([
      'beanconqueror-iconoven-thaw Aufgetaut',
      'beanconqueror-nodo-flame Selbst geröstet',
    ]);
    expect(text('.sub .shorter')).toBe('Entkoff.');
    expect(text('.side')).toBe('Archiviert');
    expect(said()).toMatch(
      /^Kiambu AA, Aufgetaut, Entkoffeiniert, Selbst geröstet, City roast, .+, Archiviert$/,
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

    expect(signs()).toEqual(['beanconqueror-nodo-flame Selbst geröstet']);
    expect(said()).toMatch(/^Kiambu AA, .*Selbst geröstet/);
    expect(said().match(/Selbst geröstet/g)?.length).toBe(1);
  });

  it('leaves "Archived" beside the name to the head above, and still says it', async () => {
    await show(stored({ finished: true }), { stateInHead: true });

    expect(element().querySelector('.side')).toBeNull();
    expect(said()).toMatch(/, Archiviert$/);
  });

  it('lets only a roaster yield where the line is tight, never the roast type of a bean without one', async () => {
    const yields = () =>
      [...element().querySelectorAll('.sub .part.yields')].map(
        (part) => part.textContent,
      );
    await show(stored());
    expect(yields()).toEqual(['The Barn']);

    settings.update((each) => ({
      ...each,
      bean_visible_list_view_parameters: {
        ...each.bean_visible_list_view_parameters,
        country: true,
      },
    }));
    await show(stored({ roaster: '' }));
    expect(sub()).toBe('City roast · Kenia');
    expect(yields()).toEqual([]);
  });

  it('counts the age on when the app comes back the next day', async () => {
    await show(stored());
    (Date.now as jasmine.Spy).and.returnValue(NOW + DAY);
    TestBed.inject(Platform).resume.next();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(cells()[0]).toBe('Bohnenalter: 20 Tage');
  });

  it('shows no age for a roast date in the future, on no level', async () => {
    const early = stored({
      roastingDate: new Date(NOW + 2 * DAY).toISOString(),
    });
    await show(early);
    expect(cells().join()).not.toContain('Bohnenalter');

    await show(early, { level: 'compact' });
    expect(sub()).toBe('');
    expect(said()).not.toContain('Tage');
  });

  it('names the last use as of the day of the clock', async () => {
    (Date.now as jasmine.Spy).and.returnValue(NOW + DAY);
    TestBed.inject(AppClock).tick();
    await show(stored(), { level: 'compact', expanded: true });

    const last = cells('.extra').find((cell) =>
      cell.startsWith(`${de.LAST_USE}:`),
    );
    expect(last).toBeDefined();
    expect(last).not.toBe(`${de.LAST_USE}: ${de.PREPARATION_LIST_YESTERDAY}`);
  });

  describe('compact', () => {
    it('shows the age below the name and the rest, without a line, rating or values', async () => {
      await show(stored({ decaffeinated: true }), { level: 'compact' });

      expect(sub()).toBe('Entkoffeiniert · 19 Tage alt');
      expect(text('app-bean-rest')).toBe('178 g von 250 g');
      expect(element().querySelector('.rule')).toBeNull();
      expect(element().querySelector('app-card-rating')).toBeNull();
      expect(cells()).toEqual([]);
      expect(said()).toBe(
        'Kiambu AA, Entkoffeiniert, 19 Tage alt, Favorit, Rest 178 von 250 Gramm',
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

    it('opens with the rating in the head, four further values, roast date, brews and last use', async () => {
      const actions: string[] = [];
      let more = 0;
      fixture.componentInstance.action.subscribe((role) => actions.push(role));
      fixture.componentInstance.more.subscribe(() => more++);
      await show(stored(), { level: 'compact', expanded: true });

      expect(text('.marks app-card-rating [aria-hidden]')).toBe('★ 4');
      const opened = cells('.extra');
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
        de.EDIT,
        de.BEAN_ACTION_BREW,
        '',
      ]);
      buttons[1].click();
      buttons[2].click();
      expect(actions).toEqual(['BREW']);
      expect(more).toBe(1);
    });
  });

  it('gives the roast type a cell in detailed instead of a place below the name, and the note two lines', async () => {
    await show(stored({ aromatics: 'Kirsche', cost: 12 }), {
      level: 'detailed',
    });

    expect(sub()).toBe('The Barn');
    const labels = cells().map((cell) => cell.split(':')[0]);
    expect(labels).toContain(de.BEAN_DATA_ROAST_NAME_TYPE);
    expect(labels).toContain(de.BEAN_DATA_AROMATICS);
    expect(labels[labels.length - 1]).toBe(de.NOTES);
    expect(
      element().querySelector('.values .bq-card-value.clamp'),
    ).not.toBeNull();
  });

  it('names the origin as one cell "Herkunft" in detailed, the country out of the line below the name', async () => {
    settings.update((each) => ({
      ...each,
      bean_visible_list_view_parameters: {
        ...each.bean_visible_list_view_parameters,
        country: true,
      },
    }));
    await show(stored(), { level: 'detailed' });

    expect(sub()).toBe('The Barn');
    expect(cells()).toContain(`${de.BEAN_CARD_ORIGIN}: Kenia`);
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

      expect(sub()).toBe('Gefroren · City roast');
      expect(text('app-bean-rest')).toBe('2 Portionen · 50 g');
      // Several portions have no bar.
      expect(signs()).toEqual(['beanconqueror-nodo-snowflake Gefroren']);
      expect(share()).toBeUndefined();
      expect(said()).toContain('2 Portionen, 50 Gramm');
      expect(text('.frozen-on')).toMatch(/^Eingefroren am \d+\. /);
      const rows = [
        ...element().querySelectorAll<HTMLButtonElement>(
          '.portions button.choice',
        ),
      ];
      expect(
        rows.map((row) =>
          row.textContent
            ?.replace(/\u00a0/g, ' ')
            .replace(/\s+/g, ' ')
            .trim(),
        ),
      ).toEqual(['Portion 1 · 25 g P2', 'Portion 2 · 25 g P1']);
      expect(
        rows.map((row) =>
          row.getAttribute('aria-label')?.replace(/\u00a0/g, ' '),
        ),
      ).toEqual([
        `Portion 1, 25 g, ${de.BEAN_DATA_FROZEN_ID} P2`,
        `Portion 2, 25 g, ${de.BEAN_DATA_FROZEN_ID} P1`,
      ]);
      // Standard shows the blend closed, beside the two values of compact.
      expect(cells()).toContain(`${de.BEAN_SORT_MIX}: Single Origin`);
      expect(element().querySelector('app-card-actions')).toBeNull();
      rows[1].click();
      expect(opened).toEqual(['P1']);
    });

    /** The quiet line of each portion row, and what the row is described by. */
    function portionNotes(): { shown: string; describedBy: boolean }[] {
      return [...element().querySelectorAll('.portions app-choice-row')].map(
        (row) => {
          const note = row.querySelector('.description');
          return {
            shown: (note?.textContent ?? '').replace(/\u00a0/g, ' ').trim(),
            describedBy:
              !!note &&
              row
                .querySelector('button.choice')
                ?.getAttribute('aria-describedby') === note.id,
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
        cells('.extra').filter((cell) =>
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

      const shown = [...cells('.values'), ...cells('.extra')];
      expect(shown).toContain(`${de.BEAN_DATA_COST}: 5,00 €`);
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

      const shown = [...cells('.values'), ...cells('.extra')];
      // The cost of the bag is the sum; the rating and open date show per portion only.
      expect(shown).toContain(`${de.BEAN_DATA_COST}: 6,00 €`);
      expect(
        shown.some((cell) => cell.startsWith(`${de.BEAN_DATA_OPEN_DATE}:`)),
      ).toBeFalse();
      expect(element().querySelector('.marks app-card-rating')).toBeNull();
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
      expect(element().querySelectorAll('.portions button.choice').length).toBe(
        5,
      );
      expect(element().querySelector('app-more-row')).toBeNull();

      const six = bag(6, () => ({}));
      await show(six[0], { portions: six, expanded: true });
      expect(element().querySelectorAll('.portions button.choice').length).toBe(
        5,
      );
      const toggle = () =>
        element().querySelector<HTMLButtonElement>('app-more-row button');
      expect(text('app-more-row button')).toBe(
        `${de.BEAN_CARD_PORTIONS_ALL} · 6`,
      );
      expect(toggle()?.getAttribute('aria-expanded')).toBe('false');
      expect(toggle()?.getAttribute('aria-controls')).toBe(
        element().querySelector('ul.portions')?.id ?? 'none',
      );

      toggle()?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((done) => requestAnimationFrame(done));

      const rows = element().querySelectorAll<HTMLButtonElement>(
        '.portions button.choice',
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
      expect(element().querySelectorAll('.portions button.choice').length).toBe(
        5,
      );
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
      expect(element().querySelectorAll('.portions button.choice').length).toBe(
        6,
      );

      fixture.componentRef.setInput('expanded', false);
      fixture.detectChanges();
      fixture.componentRef.setInput('expanded', true);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(element().querySelectorAll('.portions button.choice').length).toBe(
        5,
      );
    });

    it('names in each row what its brews left of the portion', async () => {
      usage.set(new Map([['P1', { brews: 1, grams: 10, lastBrewAt: 0 }]]));
      await show(portions[0], { portions, expanded: true });

      expect(text('app-bean-rest')).toBe('2 Portionen · 40 g');
      expect(
        [
          ...element().querySelectorAll<HTMLButtonElement>(
            '.portions button.choice .label',
          ),
        ].map((row) => row.textContent?.replace(/\u00a0/g, ' ')),
      ).toEqual(['Portion 1 · 25 g', 'Portion 2 · 15 g']);
    });

    it('brews with a frozen portion from the button after its row', async () => {
      const brewed: string[] = [];
      fixture.componentInstance.brew.subscribe((bean) =>
        brewed.push(bean.config.uuid),
      );
      await show(portions[0], { portions, expanded: true });

      const brews = [
        ...element().querySelectorAll<HTMLButtonElement>('.portions .act'),
      ];
      expect(brews.map((brew) => brew.textContent?.trim())).toEqual([
        de.BEAN_ACTION_BREW,
        de.BEAN_ACTION_BREW,
      ]);
      expect(brews.map((brew) => brew.getAttribute('aria-label'))).toEqual([
        `${de.BEAN_ACTION_BREW}, Portion 1, P2`,
        `${de.BEAN_ACTION_BREW}, Portion 2, P1`,
      ]);
      // The row first, then its button.
      expect(brews[0].previousElementSibling?.classList).toContain('choice');
      brews[1].click();
      expect(brewed).toEqual(['P1']);
    });

    it('counts thawed portions and says they are thawed', async () => {
      const thawedAt = new Date(NOW).toISOString();
      const thawed = portions.map((portion) => ({
        ...portion,
        unfrozenDate: thawedAt,
      }));
      await show(thawed[0], { portions: thawed, expanded: true });

      expect(sub()).toBe('Aufgetaut · The Barn · City roast');
      expect(text('app-bean-rest')).toBe('2 Portionen · 50 g');
      expect(share()).toBeUndefined();
      expect(text('.frozen-on')).toMatch(/^Aufgetaut · \S/);
      expect(element().querySelectorAll('.portions .act').length).toBe(2);
    });

    it('offers no brew with archived portions', async () => {
      const archived = portions.map((portion) => ({
        ...portion,
        finished: true,
      }));
      await show(archived[0], { portions: archived, expanded: true });

      expect(text('app-bean-rest')).toBe('2 Portionen · 50 g');
      expect(text('.frozen-on')).toMatch(/^Eingefroren am /);
      expect(element().querySelectorAll('.portions button.choice').length).toBe(
        2,
      );
      expect(element().querySelector('.portions .act')).toBeNull();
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
        [...element().querySelectorAll('.portions button.choice')].map(
          (row) => row.getAttribute('aria-label')?.split(',')[0],
        ),
      ).toEqual(['Portion 2', 'Portion 3']);
    });

    it('says since when it is frozen in compact', async () => {
      await show(portions[0], { portions, level: 'compact' });

      expect(sub()).toMatch(/^Gefroren · seit \d+\./);
      expect(text('app-bean-rest')).toBe('2 Portionen · 50 g');
      expect(element().querySelector('.frozen-on')).toBeNull();
    });

    it('offers thawing on a frozen bean and taking back an archived one', async () => {
      await show(stored({ frozenDate: frozen }), { expanded: true });
      // In the freezer it waits: what is left, no bar.
      expect(text('app-bean-rest')).toBe('178 g');
      expect(signs()).toEqual(['beanconqueror-nodo-snowflake Gefroren']);
      expect(share()).toBeUndefined();
      expect(text('app-card-actions')).toContain(de.BEAN_ACTION_THAW);
      // It barely ages in the freezer: the age says it is paused.
      expect(cells()[0]).toBe('Bohnenalter: 18 Tage · pausiert');

      await show(stored({ finished: true }), { expanded: true });
      expect(text('app-card-actions')).toContain(de.BEANS_UNARCHIVE);
      // Archived on the day of its last brew, not frozen: no pause.
      expect(cells()[0]).toBe('Bohnenalter: 18 Tage');
    });

    it('names a bean frozen on its own in compact by its id, opened with the day frozen and its paused age', async () => {
      await show(stored({ frozenDate: frozen, frozenId: 'g6h3j0' }), {
        level: 'compact',
        expanded: true,
      });

      expect(sub()).toBe('Gefroren · g6h3j0');
      expect(text('app-bean-rest')).toBe('178 g');
      // After the further values the card shows: frozen on and the age.
      expect(cells('.extra').slice(-2)).toEqual([
        jasmine.stringMatching(/^Eingefroren am: \d+\. /),
        'Bohnenalter: 18 Tage · pausiert',
      ]);
    });

    it('calls a bean frozen whole and brewed empty an empty bag', async () => {
      usage.set(new Map([['kiambu', { brews: 9, grams: 250, lastBrewAt: 1 }]]));
      await show(stored({ frozenDate: frozen }));
      expect(text('app-bean-rest')).toBe('leer · Beutel 250 g');
    });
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
});
