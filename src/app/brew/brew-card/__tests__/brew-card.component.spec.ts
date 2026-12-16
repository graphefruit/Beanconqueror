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
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIMillStorage } from '../../../../services/uiMillStorage';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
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
    return Object.assign(new Brew(), {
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

  /** The values shown, label and value, in their order; units spaced as words. */
  function values(selector = '[bqValues] .bq-card-value'): string[] {
    return [...element().querySelectorAll(selector)].map((cell) =>
      `${cell.querySelector('.bq-card-value-label').textContent.trim()}: ${cell
        .querySelector('.bq-card-value-text')
        ?.textContent.trim()}`.replace(/\u00a0/g, ' '),
    );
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
            whenOf: () => 'Heute · 08:14',
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    fixture = TestBed.createComponent(BrewCardComponent);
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

  it('heads the card with the beans, when and with what, and the first six chosen values', () => {
    render(makeBrew());

    expect(element().querySelector('.title').textContent).toContain(
      'Kiambu AA',
    );
    expect(
      [...element().querySelectorAll('.part')].map((part) =>
        part.textContent.trim(),
      ),
    ).toEqual(['Heute 08:14', 'V60 02']);
    // Ratio, time and temperature in the app language, as the preview of the card shows them.
    expect(values()).toEqual([
      'Bewertung: ★ 4,5',
      'Dosis: 15 g',
      'Wassermenge: 250 g',
      'Brühverhältnis: 1 : 16,7',
      'Brühzeit: 3:10',
      'Mahlgrad: 24',
      'Brühtemperatur: 93 °C',
    ]);
    // Opened only: more values, the note and the actions.
    expect(element().querySelector('.note')).toBeNull();
    expect(element().querySelector('app-card-actions')).toBeNull();
  });

  it('shows the values anew when the language of the app changes', () => {
    render(makeBrew());
    expect(values()[0]).toBe('Bewertung: ★ 4,5');

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    fixture.detectChanges();

    expect(values()[0]).toBe(`${en.BREW_DATA_RATING}: ★ 4.5`);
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

  it('says the values after the name in words, the rating of its scale', () => {
    render(makeBrew());
    const said = element().querySelector('.title .visually-hidden');
    expect(said.textContent.replace(/\u00a0/g, ' ')).toContain(
      'Heute, 08:14, V60 02, Bewertung 4,5 von 5, Dosis 15 g, Wassermenge 250 g, Brühverhältnis 1 zu 16,7, Brühzeit 3 Minuten 10 Sekunden',
    );
    // The values are only shown.
    expect(
      element()
        .querySelector('[bqValues] .bq-card-value-label')
        .closest('[aria-hidden="true"]'),
    ).not.toBeNull();
  });

  it('has a heart of its own at the end of the head, pressed for a favourite', () => {
    render(makeBrew({ favourite: true }));

    expect(heart().closest('.marks')).not.toBeNull();
    expect(heart().closest('button.head')).toBeNull();
    expect(heart().getAttribute('aria-pressed')).toBe('true');
    expect(heart().getAttribute('aria-label')).toBe(
      'Favorit, Kiambu AA, Heute · 08:14',
    );
    heart().click();
    expect(emitted).toEqual(['favourite']);
  });

  describe('in the head', () => {
    // The tokens of the app, which tests do not load.
    const TOKENS = {
      '--bq-space-1': '4px',
      '--bq-space-2': '8px',
      '--bq-space-3': '12px',
      '--bq-space-4': '16px',
      '--bq-space-6': '24px',
      '--bq-space-8': '32px',
      '--bq-card-pad': '12px',
      '--bq-touch-target': '44px',
    };

    beforeEach(() => {
      for (const [name, value] of Object.entries(TOKENS)) {
        document.documentElement.style.setProperty(name, value);
      }
    });

    afterEach(() => {
      for (const name of Object.keys(TOKENS)) {
        document.documentElement.style.removeProperty(name);
      }
    });

    it('keeps the tap of the heart 8 above the arrow and inside the card', () => {
      render(makeBrew({ favourite: true }));
      const tap = heart().getBoundingClientRect();
      const arrow = element()
        .querySelector('.marks .chevron')
        .getBoundingClientRect();
      const card = element()
        .querySelector('app-list-row')
        .getBoundingClientRect();
      expect(tap.width).toBe(44);
      expect(tap.height).toBe(44);
      expect(arrow.top - tap.bottom).toBeGreaterThanOrEqual(8);
      expect(tap.top).toBeGreaterThanOrEqual(card.top);
      expect(tap.right).toBeLessThanOrEqual(card.right);
    });

    it('takes a tap on the heart itself, and leaves one on the trophy to the card', () => {
      settings.set(Object.assign(new Settings(), { best_brew: true }));
      render(makeBrew({ favourite: true, best_brew: true }));
      expect(getComputedStyle(heart()).pointerEvents).toBe('auto');
      const trophy = element()
        .querySelector('.marks .best')
        .getBoundingClientRect();
      const hit = document.elementFromPoint(
        trophy.left + trophy.width / 2,
        trophy.top + trophy.height / 2,
      );
      expect(trophy.width).toBeGreaterThan(0);
      expect(hit.closest('button')?.classList).toContain('head');
    });
  });

  it('keeps the heart without a rating, and no empty cell for it', () => {
    render(makeBrew({ rating: 0 }));
    expect(values()[0]).toBe('Dosis: 15 g');
    expect(heart().closest('.marks')).not.toBeNull();
    expect(heart().getAttribute('aria-pressed')).toBe('false');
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

    expect(values().slice(0, 3)).toEqual([
      'Bewertung: 8/10',
      'Dosis: 15 g',
      'Getränkemenge: 36,2 g',
    ]);
  });

  it('shows up to four more chosen values, the note and the actions once opened', () => {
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

    expect(
      values('[bqExtra] .bq-card-value').map((value) => value.split(':')[0]),
    ).toEqual([
      'Gelöste Stoffe (TDS %)',
      'Extraktionsausbeute',
      'Mühle',
      'Getränkemenge',
    ]);
    expect(values('[bqExtra] .bq-card-value')[1]).toBe(
      'Extraktionsausbeute: 20,98 %',
    );
    expect(values('[bqExtra] .bq-card-value')[2]).toBe('Mühle: Comandante C40');
    // Each part reaches its slot, 16 apart: the values and the note in the
    // part an open card adds, the actions as its last line.
    const row = element().querySelector('app-list-row');
    expect(row.querySelector('.extra > app-card-values')).not.toBeNull();
    expect(row.querySelector('.extra > .note')).not.toBeNull();
    expect(row.querySelector('.panel > app-card-actions')).not.toBeNull();
    expect(
      row.querySelector('.panel > .bq-card-values, .panel > .note'),
    ).toBeNull();
    expect(element().querySelector('.note').textContent).toContain(
      'Klar, Beere, lang im Abgang.',
    );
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
    render(makeBrew(), true);

    expect(values().map((value) => value.split(':')[0])).not.toContain(
      'Bewertung',
    );
    expect(values().map((value) => value.split(':')[0])).not.toContain(
      'Brühzeit',
    );
    expect(element().querySelector('.note')).toBeNull();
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
    expect(labels).not.toContain('Dosis');
    expect(labels).not.toContain('Brühverhältnis');
    expect(labels[0]).toBe('Bewertung');
    expect(element().querySelector('.note')).toBeNull();
    expect(element().querySelector('app-list-row').textContent).not.toContain(
      '15 g',
    );
  });

  describe('in the view of the list', () => {
    const labels = (selector?: string) =>
      values(selector).map((value) => value.split(':')[0]);

    it('shows the head and the rating in compact, the rest of standard once opened', () => {
      render(makeBrew(), false, 'compact');
      expect(values()).toEqual(['Bewertung: ★ 4,5']);

      render(makeBrew(), true, 'compact');
      expect(values()).toEqual(['Bewertung: ★ 4,5']);
      expect(labels('[bqExtra] .bq-card-value')).toEqual([
        'Dosis',
        'Wassermenge',
        'Brühverhältnis',
        'Brühzeit',
        'Mahlgrad',
      ]);
    });

    it('shows all values the brew has in detailed, without a limit', () => {
      render(makeBrew(), false, 'detailed');

      expect(labels()).toEqual([
        'Bewertung',
        'Dosis',
        'Wassermenge',
        'Brühverhältnis',
        'Brühzeit',
        'Mahlgrad',
        'Brühtemperatur',
        'Mühle',
        'Getränkemenge',
      ]);
    });

    it('shows the beverage of an espresso in compact once opened', () => {
      const brew = makeBrew({ brew_beverage_quantity: 36 });
      preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
      render(brew, true, 'compact');

      expect(values()).toEqual(['Bewertung: ★ 4,5']);
      expect(labels('[bqExtra] .bq-card-value')).toContain('Getränkemenge');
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

      expect(values()).toEqual(['Dosis: 15 g']);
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

    expect(values().map((value) => value.split(':')[0])).not.toContain(
      'Bewertung',
    );
    expect(values().map((value) => value.split(':')[0])).toContain('Dosis');
  });
});
