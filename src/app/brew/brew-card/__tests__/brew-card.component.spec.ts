import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { Bean } from '../../../../classes/bean/bean';
import { Brew, BrewInstanceHelper } from '../../../../classes/brew/brew';
import { Mill } from '../../../../classes/mill/mill';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { IBrew } from '../../../../interfaces/brew/iBrew';
import { BrewBeanNames } from '../../../../services/brewBeanNames/brew-bean-names';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIMillStorage } from '../../../../services/uiMillStorage';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { AppClock } from '../../../../stores/core/app-clock';
import { CardLevel } from '../../../../stores/core/card-level-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BrewMenu } from '../../brew-menu';
import { BrewCardComponent } from '../brew-card.component';

interface Statics {
  instance?: unknown;
}

describe('BrewCardComponent', () => {
  let fixture: ComponentFixture<BrewCardComponent>;
  let settings: WritableSignal<Settings>;
  let preparation: Preparation;
  let shares = '';
  const emitted: string[] = [];

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function makeBrew(values: Partial<Brew> = {}): Brew {
    const bean = new Bean();
    bean.config.uuid = 'bean-1';
    bean.name = 'Kiambu AA';
    preparation = new Preparation();
    preparation.config.uuid = 'prep-1';
    preparation.name = 'V60 02';
    const mill = new Mill();
    mill.config.uuid = 'mill-1';
    mill.name = 'Comandante C40';
    (UIBeanStorage as unknown as Statics).instance = { getByUUID: () => bean };
    (UIPreparationStorage as unknown as Statics).instance = {
      getByUUID: () => preparation,
    };
    (UIMillStorage as unknown as Statics).instance = { getByUUID: () => mill };
    (UISettingsStorage as unknown as Statics).instance = {
      getSettings: () => settings(),
    };
    const brew = new Brew();
    brew.config.unix_timestamp = new Date(2026, 11, 14, 8, 14).getTime() / 1000;
    return Object.assign(brew, {
      bean: 'bean-1',
      method_of_preparation: 'prep-1',
      mill: 'mill-1',
      rating: 4.5,
      grind_weight: 15,
      brew_quantity: 250,
      brew_time: 190,
      grind_size: '24',
      brew_temperature: 93,
      tds: 1.38,
      brew_beverage_quantity: 228,
      note: 'Klar, Beere, lang im Abgang.',
      ...values,
    });
  }

  function render(
    brew: Brew,
    expanded = false,
    level: CardLevel = 'standard',
  ): void {
    fixture.componentRef.setInput('brew', brew);
    fixture.componentRef.setInput('expanded', expanded);
    fixture.componentRef.setInput('level', level);
    fixture.detectChanges();
  }

  /** What `element` shows, without what only a screen reader reads. */
  function shown(element: Element): string {
    const copy = element.cloneNode(true) as Element;
    copy
      .querySelectorAll('.visually-hidden')
      .forEach((hidden) => hidden.remove());
    return copy.textContent
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** The values shown, label and value, in their order; units spaced as words. */
  function values(selector = '[bqValues] .bq-card-value'): string[] {
    return [...element().querySelectorAll(selector)]
      .filter((cell) => getComputedStyle(cell).display !== 'none')
      .map(
        (cell) =>
          `${shown(cell.querySelector('.bq-card-value-label'))}: ${shown(
            cell.querySelector('.bq-card-value-text'),
          )}`,
      );
  }

  /** The line of compact below the title, as shown. */
  function line(): string | undefined {
    const flow = element().querySelector('app-brew-line');
    return flow ? shown(flow) : undefined;
  }

  function rating(): Element | null {
    return element().querySelector('.marks app-card-rating');
  }

  function heart(): HTMLButtonElement {
    return element().querySelector('button.heart');
  }

  beforeEach(() => {
    emitted.length = 0;
    BrewInstanceHelper.setEntryAmountBackToZero();
    settings = signal(new Settings());
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: SettingsStore, useValue: { settings } },
        {
          provide: BrewMenu,
          useValue: {
            nameOf: (brew: Brew) => brew.getBean().name,
            whenParts: () => ['Heute', '08:14'],
          },
        },
        {
          provide: BrewBeanNames,
          useValue: {
            view: (brew: Brew) => ({
              name: brew.getBean().name,
              sharesText: shares,
            }),
            textsOf: () => ({}),
          },
        },
        // 14 December 2026, 20:00: the brews of the tests are of today.
        {
          provide: AppClock,
          useValue: { today: signal(new Date(2026, 11, 14, 20).getTime()) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    shares = '';
    fixture = TestBed.createComponent(BrewCardComponent);
    // A phone of 390: two columns of values.
    element().style.width = '358px';
    fixture.componentInstance.action.subscribe((role) => emitted.push(role));
    fixture.componentInstance.more.subscribe(() => emitted.push('more'));
    fixture.componentInstance.favourite.subscribe(() =>
      emitted.push('favourite'),
    );
    fixture.componentInstance.toggled.subscribe(() => emitted.push('toggled'));
  });

  afterEach(() => {
    (UIBeanStorage as unknown as Statics).instance = undefined;
    (UIPreparationStorage as unknown as Statics).instance = undefined;
    (UIMillStorage as unknown as Statics).instance = undefined;
    (UISettingsStorage as unknown as Statics).instance = undefined;
  });

  it('heads the card with the beans, when and with what, the rating, and the recipe in pairs', () => {
    render(makeBrew());

    expect(element().querySelector('.title').textContent).toContain(
      'Kiambu AA',
    );
    expect(
      [...element().querySelectorAll('.part')].map((part) =>
        part.textContent.trim(),
      ),
    ).toEqual(['Heute 08:14', 'V60 02']);
    expect(shown(rating())).toBe('★ 4,5');
    expect(rating().querySelector('.visually-hidden').textContent).toBe(
      'Bewertung 4,5 von 5',
    );
    expect(values()).toEqual([
      'Dosis → Menge: 15 g → 250 g',
      'Verhältnis · Zeit: 1 : 16,7 · 3:10',
      'Mahlgrad: 24',
      'Brühtemperatur: 93 °C',
      'Mühle: Comandante C40',
      'Erster Tropfen: –',
    ]);
    expect(line()).toBeUndefined();
    // Opened only: more values, the note and the actions.
    expect(element().querySelector('[bqExtra]')).toBeNull();
    expect(element().querySelector('app-card-actions')).toBeNull();
  });

  it('shows the values anew when the language of the app changes', () => {
    render(makeBrew());
    expect(values()[0]).toBe('Dosis → Menge: 15 g → 250 g');

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    fixture.detectChanges();

    expect(values()[0]).toBe(`${en.BREW_CARD_DOSE_AMOUNT}: 15 g → 250 g`);
  });

  // Older versions stored the grind size as a number; the list must render.
  it('shows a grind size stored as a number by an older version', () => {
    const stored = JSON.parse(JSON.stringify(makeBrew())) as IBrew;
    (stored as unknown as Record<string, unknown>).grind_size = 24;
    const brew = new Brew();
    brew.initializeByObject(stored);
    render(brew);

    expect(values()).toContain('Mahlgrad: 24');
  });

  it('names the card button short and reads the values as a list after it, with their units', () => {
    render(makeBrew());
    const head = element().querySelector('button.head');
    const said = head.querySelector('.title .visually-hidden').textContent;
    expect(said).toBe(', Heute, 08:14, V60 02');
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(head.textContent).not.toContain('Dosis');
    const values = element().querySelector('app-list-row .values');
    expect(values.closest('[aria-hidden="true"]')).toBeNull();
    const recipe = values.querySelector('[data-key="recipe"]');
    expect(recipe.querySelector('dt .visually-hidden').textContent).toBe(
      'Dosis und Wassermenge',
    );
    expect(recipe.querySelector('dd .visually-hidden').textContent).toBe(
      '15\u00a0g und 250\u00a0g',
    );
    expect(
      values.querySelector('[data-key="ratio_time"] dd .visually-hidden')
        .textContent,
    ).toBe('1 zu 16,7 und 3 Minuten 10 Sekunden');
  });

  it('shows only the time under the head of its day', () => {
    render(makeBrew());
    fixture.componentRef.setInput('timeOnly', true);
    fixture.detectChanges();
    expect(
      [...element().querySelectorAll('.part')].map((part) =>
        part.textContent.trim(),
      ),
    ).toEqual(['08:14', 'V60 02']);
    // The day is still said with the card.
    expect(element().querySelector('.title .visually-hidden').textContent).toBe(
      ', Heute, 08:14, V60 02',
    );
  });

  it('keeps the title to one line in compact and standard, two in detailed', () => {
    render(makeBrew());
    expect(element().querySelector('app-list-row').classList).toContain(
      'one-line',
    );
    render(makeBrew(), false, 'detailed');
    expect(element().querySelector('app-list-row').classList).toContain(
      'two-lines',
    );
  });

  it('closed, shows a favourite only as a mark in the head and says it with the card', () => {
    render(makeBrew({ favourite: true }));

    expect(heart()).toBeNull();
    const mark = element().querySelector('.marks app-card-favourite-mark');
    expect(mark).not.toBeNull();
    expect(mark.querySelector('ion-icon').getAttribute('aria-hidden')).toBe(
      'true',
    );
    const said = element().querySelector(
      'button.head .title .visually-hidden',
    ).textContent;
    expect(said).toContain('Favorit');
  });

  it('closed, shows no heart at all for a brew that is no favourite', () => {
    render(makeBrew({ favourite: false }));
    expect(heart()).toBeNull();
    expect(element().querySelector('app-card-favourite-mark')).toBeNull();
    expect(
      element().querySelector('button.head .title .visually-hidden')
        .textContent,
    ).not.toContain('Favorit');
  });

  it('opened, puts the heart first in the bar, left of "Edit", and keeps the card open on a tap', () => {
    render(makeBrew({ favourite: true }), true);

    const bar = [
      ...element().querySelectorAll<HTMLButtonElement>(
        'app-card-actions button',
      ),
    ];
    expect(bar[0]).toBe(heart());
    expect(bar[1].textContent.trim()).toBe('Bearbeiten');
    expect(heart().getAttribute('aria-pressed')).toBe('true');
    expect(heart().getAttribute('aria-label')).toBe(
      'Favorit, Kiambu AA, Heute · 08:14',
    );
    // The mark stays visible while open, so a tap on the heart shows at once.
    const mark = element().querySelector('.marks app-card-favourite-mark');
    expect(getComputedStyle(mark).visibility).not.toBe('hidden');
    heart().click();
    expect(emitted).toEqual(['favourite']);
  });

  it('leaves the end of the head to the rating and the arrow', () => {
    render(makeBrew({ rating: 0, favourite: false }), true);
    expect(rating()).toBeNull();
    expect(values()[0]).toBe('Dosis → Menge: 15 g → 250 g');
    expect(element().querySelector('.marks button')).toBeNull();
    expect(heart().getAttribute('aria-pressed')).toBe('false');
  });

  it('marks what an older brew lacks with "–" at its place, said as not recorded', () => {
    render(
      makeBrew({
        rating: 0,
        brew_quantity: 0,
        brew_time: 0,
        grind_size: '',
        brew_temperature: 0,
      }),
    );
    expect(values()).toEqual([
      'Dosis → Menge: 15 g → –',
      'Verhältnis · Zeit: – · –',
      'Mahlgrad: –',
      'Brühtemperatur: –',
      'Mühle: Comandante C40',
      'Erster Tropfen: –',
    ]);
    expect(
      element().querySelector('[data-key="grind_size"] dd .visually-hidden')
        .textContent,
    ).toBe('nicht erfasst');
    render(makeBrew({ brew_quantity: 0 }), false, 'compact');
    expect(line()).toBe('15 g → – Menge');
  });

  it('draws the line below the head in standard, not in compact', () => {
    render(makeBrew({}));
    expect(element().querySelector('app-list-row .rule')).not.toBeNull();
    fixture.componentRef.setInput('level', 'compact');
    fixture.detectChanges();
    expect(element().querySelector('app-list-row .rule')).toBeNull();
  });

  it('shows the beverage of an espresso and a rating out of the scale as points', () => {
    settings.set(Object.assign(new Settings(), { brew_rating: 10 }));
    const brew = makeBrew({ rating: 8, brew_beverage_quantity: 36.2 });
    preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    render(brew);

    expect(shown(rating())).toBe('8/10');
    expect(values()[0]).toBe('Dosis → Getränk: 15 g → 36,2 g');
  });

  it('shows the chosen values beyond the closed card, the note and the actions once opened', () => {
    settings.set(
      Object.assign(new Settings(), {
        manage_parameters: { ...new Settings().manage_parameters, tds: true },
        visible_list_view_parameters: {
          ...new Settings().visible_list_view_parameters,
          note: true,
        },
      }),
    );
    render(makeBrew(), true);

    // Closed, the card holds compact and six values besides.
    expect(values('[bqValues] .bq-card-value')).toContain(
      'Extraktionsausbeute: 20,98 %',
    );
    expect(values('[bqValues] .bq-card-value')).toContain(
      'Mühle: Comandante C40',
    );
    expect(
      values('[bqExtra] .bq-card-value').map((value) => value.split(':')[0]),
    ).toEqual(['Getränkemenge', 'Notizen']);
    expect(values('[bqExtra] .bq-card-value')[1]).toBe(
      'Notizen: Klar, Beere, lang im Abgang.',
    );
    // Each part reaches its slot, 16 apart: the values in the part an open
    // card adds, the actions as its last line.
    const row = element().querySelector('app-list-row');
    expect(row.querySelector('.extra > app-card-values')).not.toBeNull();
    expect(row.querySelector('.panel > app-card-actions')).not.toBeNull();
    expect(row.querySelector('.panel > app-card-values')).toBeNull();
    const buttons = [
      ...element().querySelectorAll<HTMLButtonElement>(
        'app-card-actions .pill',
      ),
    ];
    expect(buttons.map((button) => button.textContent.trim())).toEqual([
      'Bearbeiten',
      'Wiederholen',
    ]);
    buttons[1].click();
    element()
      .querySelector<HTMLButtonElement>('app-card-actions .more')
      .click();
    expect(emitted).toEqual(['REPEAT', 'more']);
  });

  it('shows a value only where the list view switches it on', () => {
    settings.set(
      Object.assign(new Settings(), {
        visible_list_view_parameters: {
          ...new Settings().visible_list_view_parameters,
          rating: false,
          brew_time: false,
          note: false,
        },
      }),
    );
    render(makeBrew());
    expect(rating()).toBeNull();
    render(makeBrew(), true);

    const labels = values().map((value) => value.split(':')[0]);
    expect(labels).not.toContain('Brühzeit');
    expect(labels).toContain('Brühverhältnis');
    expect(element().querySelector('[data-key="note"]')).toBeNull();
  });

  it('shows no value and no note of a field that is not in the form', () => {
    settings.set(
      Object.assign(new Settings(), {
        manage_parameters: {
          ...new Settings().manage_parameters,
          grind_weight: false,
          note: false,
        },
        visible_list_view_parameters: {
          ...new Settings().visible_list_view_parameters,
          note: true,
        },
      }),
    );
    render(makeBrew(), true);

    const labels = values().map((value) => value.split(':')[0]);
    expect(labels).not.toContain('Dosis → Menge');
    expect(labels).not.toContain('Brühverhältnis');
    expect(labels[0]).toBe('Wassermenge');
    expect(element().querySelector('[data-key="note"]')).toBeNull();
    expect(element().querySelector('app-list-row').textContent).not.toContain(
      '15 g',
    );
  });

  describe('in the view of the list', () => {
    const labels = (selector?: string) =>
      values(selector).map((value) => value.split(':')[0]);

    it('shows compact as one line below the title, the rest of standard once opened', () => {
      render(makeBrew(), false, 'compact');
      expect(values()).toEqual([]);
      expect(line()).toBe('15 g → 250 g Menge');
      expect(rating()).toBeNull();
      // The line belongs to the name of the card.
      expect(
        element().querySelector('button.head app-brew-line .visually-hidden')
          .textContent,
      ).toBe(', Dosis 15\u00a0g, Wassermenge 250\u00a0g');

      render(makeBrew(), true, 'compact');
      expect(shown(rating())).toBe('★ 4,5');
      // Four values besides the rating in the head.
      expect(labels('[bqExtra] .bq-card-value')).toEqual([
        'Verhältnis · Zeit',
        'Mahlgrad',
        'Brühtemperatur',
        'Mühle',
      ]);
    });

    it('shows all values the brew has in detailed, without a limit, and the shares of several beans', () => {
      shares = 'Kiambu AA 9 g, Guji 6 g';
      render(makeBrew(), false, 'detailed');

      expect(labels()).toEqual([
        'Dosis → Menge',
        'Verhältnis · Zeit',
        'Mahlgrad',
        'Brühtemperatur',
        'Mühle',
        'Getränkemenge',
        'Bohnen',
      ]);
      expect(shown(rating())).toBe('★ 4,5');
    });

    it('shows the beverage of an espresso in compact', () => {
      const brew = makeBrew({ brew_beverage_quantity: 36 });
      preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
      render(brew, true, 'compact');

      expect(line()).toBe('15 g → 36 g Getränk');
      expect(labels('[bqExtra] .bq-card-value')).not.toContain('Wassermenge');
    });

    it('follows the views of a method with its own fields', () => {
      const brew = makeBrew();
      preparation.use_custom_parameters = true;
      preparation.manage_parameters = {
        ...new Settings().manage_parameters,
      };
      preparation.visible_list_view_parameters = {
        ...new Settings().visible_list_view_parameters,
      };
      preparation.card_view = { compact: ['grind_weight'] };
      render(brew, false, 'compact');

      expect(line()).toBe('15 g Dosis');
    });
  });

  describe('of a brew from another app', () => {
    const from = (imported: unknown) =>
      makeBrew({
        customInformation: {
          imported,
        } as unknown as Brew['customInformation'],
      });
    const XBLOOM = {
      source: 'xbloom',
      sourceName: 'xBloom',
      device: 'xBloom Studio',
      sourceUrl: 'https://example.com/brews/42',
      schema: 1,
    };

    function source(): HTMLElement | null {
      return element().querySelector('app-brew-source');
    }

    it('names the app below the values in standard and detailed, without device and link', () => {
      for (const level of ['standard', 'detailed'] as const) {
        render(from(XBLOOM), false, level);

        expect(shown(source())).toBe('Von xBloom');
        expect(source().closest('.values').lastElementChild).toBe(source());
        // Read after the values of the card, not shown alone.
        expect(source().closest('[aria-hidden="true"]')).toBeNull();
        expect(source().querySelector('a, button')).toBeNull();
      }
    });

    it('names nothing in compact, closed or opened', () => {
      for (const expanded of [false, true]) {
        render(from(XBLOOM), expanded, 'compact');
        expect(source()).toBeNull();
      }
    });

    it('has room for 24 characters of the name', () => {
      render(from({ ...XBLOOM, sourceName: 'Example Brewer Companion App' }));
      expect(shown(source())).toBe('Von Example Brewer…');

      render(from({ ...XBLOOM, sourceName: 'x'.repeat(512) }));
      expect(shown(source())).toBe(`Von ${'x'.repeat(23)}…`);
    });

    it('is the card of any other brew for what a backup holds instead of a source', () => {
      for (const imported of ['xBloom', 42, null, undefined, [], {}]) {
        render(from(imported));
        expect(source()).toBeNull();
      }
      render(makeBrew({ customInformation: null }));
      expect(source()).toBeNull();
      expect(values().length).toBe(6);
    });
  });

  it('reads the form of a method with its own fields', () => {
    const brew = makeBrew();
    preparation.use_custom_parameters = true;
    preparation.manage_parameters = {
      ...preparation.manage_parameters,
      rating: false,
    };
    preparation.visible_list_view_parameters = {
      ...new Settings().visible_list_view_parameters,
    };
    render(brew);

    expect(rating()).toBeNull();
    expect(values().map((value) => value.split(':')[0])).toContain(
      'Dosis → Menge',
    );
  });
});
