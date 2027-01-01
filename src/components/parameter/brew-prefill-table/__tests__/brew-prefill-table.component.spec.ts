import {
  provideZonelessChangeDetection,
  signal,
  WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { SettingsCommands } from '../../../../stores/settings/settings-commands';
import {
  applyPatch,
  SettingsPatch,
} from '../../../../stores/settings/settings-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import {
  CustomParameters,
  provideSettingsEditor,
} from '../../custom-parameter-editor';
import { BrewPrefillTableComponent } from '../brew-prefill-table.component';

describe('BrewPrefillTableComponent', () => {
  let settings: WritableSignal<Settings>;
  let saveCustomParameters: jasmine.Spy;
  let fixture: ComponentFixture<BrewPrefillTableComponent>;
  let element: HTMLElement;

  beforeEach(() => {
    settings = signal(new Settings());
    saveCustomParameters = jasmine
      .createSpy('saveCustomParameters')
      .and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [BrewPrefillTableComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        provideSettingsEditor(),
        { provide: PreparationCommands, useValue: { saveCustomParameters } },
        {
          provide: SettingsCommands,
          useValue: {
            change: (patch: SettingsPatch) => {
              const draft = JSON.parse(JSON.stringify(settings())) as Settings;
              applyPatch(draft, patch);
              settings.set(draft);
              return Promise.resolve(true);
            },
          },
        },
        { provide: SettingsStore, useValue: { settings } },
        { provide: UIAlert, useValue: {} },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  async function render(data: CustomParameters): Promise<void> {
    fixture = TestBed.createComponent(BrewPrefillTableComponent);
    fixture.componentRef.setInput('data', data);
    fixture.componentRef.setInput('name', 'V60');
    await fixture.whenStable();
    element = fixture.nativeElement as HTMLElement;
  }

  function method(own = true): Preparation {
    const preparation = new Preparation();
    preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
    preparation.use_custom_parameters = own;
    return preparation;
  }

  const words = (part: Element) =>
    part.textContent?.replace(/\s+/g, ' ').trim();
  const switches = () =>
    [...element.querySelectorAll('app-switch-row')].map((row) => ({
      name: words(row.querySelector('.name')),
      on: row.querySelector('ion-toggle').checked,
      hint: words(
        row.querySelector('.hint span:not(.unseen)') ??
          row.querySelector('p.hint') ??
          document.createElement('p'),
      ),
    }));
  const tap = async (id: 'prefill' | 'method') => {
    const toggle = element.querySelector<HTMLIonToggleElement>(
      `[data-switch=${id}] ion-toggle`,
    );
    toggle.dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: !toggle.checked } }),
    );
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  const columns = () =>
    [...element.querySelectorAll('thead th .long')].map(words);
  const rowNames = () =>
    [...element.querySelectorAll('tbody tr:not(.sources) th')].map(words);

  it('lets the template choose whether a brew starts with the method used last, and says what "off" means', async () => {
    const template = new Settings();
    template.default_last_coffee_parameters.method_of_preparation = false;
    settings.set(template);
    await render(settings());

    expect(switches()).toEqual([
      {
        name: de.FIELDS_PREFILL_SWITCH,
        on: false,
        hint: de.FIELDS_PREFILL_TEMPLATE_OFF,
      },
      {
        name: de.FIELDS_PREFILL_METHOD,
        on: false,
        hint: de.FIELDS_PREFILL_METHOD_OFF,
      },
    ]);

    await tap('method');
    fixture.componentRef.setInput('data', settings());
    await fixture.whenStable();
    expect(
      settings().default_last_coffee_parameters.method_of_preparation,
    ).toBeTrue();
    expect(switches()[1]).toEqual({
      name: de.FIELDS_PREFILL_METHOD,
      on: true,
      hint: '',
    });
  });

  it('has no switch for the method used last at a method, and one for repeating only with own fields', async () => {
    await render(method(false));
    expect(switches().map(({ name }) => name)).toEqual([
      de.FIELDS_PREFILL_SWITCH,
    ]);

    await render(method());
    expect(switches()).toEqual([
      { name: de.FIELDS_PREFILL_SWITCH, on: false, hint: '' },
      {
        name: de.FIELDS_REPEAT_SWITCH,
        on: false,
        hint: de.FIELDS_REPEAT_SWITCH_OFF,
      },
    ]);
  });

  it('has a column for a new brew only where it takes something over', async () => {
    const preparation = method();
    await render(preparation);
    expect(columns()).toEqual([de.FIELDS_COLUMN_REPEAT]);

    await tap('prefill');
    expect(columns()).toEqual([de.FIELDS_COLUMN_NEW, de.FIELDS_COLUMN_REPEAT]);
    expect(saveCustomParameters).toHaveBeenCalledOnceWith(
      preparation.config.uuid,
      { manage_parameters: { set_last_coffee_brew: true } },
    );
  });

  it('lists the fields of the form in its order, without method, brew time and photos', async () => {
    const preparation = method();
    for (const key of Object.keys(preparation.manage_parameters)) {
      Object.assign(preparation.manage_parameters, {
        [key]: [
          'bean_type',
          'method_of_preparation',
          'grind_size',
          'set_custom_brew_time',
          'attachments',
        ].includes(key),
      });
    }
    await render(preparation);

    expect(rowNames()).toEqual([
      de.BREW_DATA_BEAN_TYPE,
      de.BREW_DATA_GRIND_SIZE,
    ]);
  });

  it('only shows the choice of the template where that counts, without a button', async () => {
    const template = new Settings();
    template.manage_parameters.set_last_coffee_brew = true;
    template.default_last_coffee_parameters.grind_size = false;
    settings.set(template);
    const preparation = method();
    preparation.repeat_coffee_parameters.repeat_coffee_active = true;
    await render(preparation);
    const grind = [...element.querySelectorAll('tbody tr')].find(
      (row) => words(row.querySelector('th')) === de.BREW_DATA_GRIND_SIZE,
    );

    expect([...element.querySelectorAll('.sources td')].map(words)).toEqual([
      'aus der Vorlage',
      'eigene',
    ]);
    const [fresh, repeated] = grind.querySelectorAll('td');
    expect(fresh.querySelector('button')).toBeNull();
    expect(words(fresh)).toContain(
      de.FIELDS_PREFILL_FROM_TEMPLATE_NO_SCREEN_READER,
    );
    expect(repeated.querySelector('button')?.getAttribute('aria-label')).toBe(
      'Mahlgrad beim Wiederholen übernehmen',
    );
    expect(element.querySelector('app-note-card')?.textContent).toMatch(
      /V60 übernimmt \d+ Werte nach der Auswahl der Vorlage/,
    );
  });

  it('warns differently where the template chooses no value of this form', async () => {
    const template = new Settings();
    template.manage_parameters.set_last_coffee_brew = true;
    for (const key of Object.keys(template.default_last_coffee_parameters)) {
      Object.assign(template.default_last_coffee_parameters, { [key]: false });
    }
    settings.set(template);
    await render(method());

    expect(words(element.querySelector('app-note-card p'))).toBe(
      de.FIELDS_DESPITE_NONE,
    );
  });

  it('switches a field in the table and stores only that', async () => {
    const preparation = method();
    preparation.repeat_coffee_parameters.repeat_coffee_active = true;
    await render(preparation);
    const box = () =>
      element.querySelector<HTMLElement>('[data-cell=repeated-grind_size]');
    expect(box().getAttribute('aria-checked')).toBe('true');

    box().click();
    await fixture.whenStable();

    expect(box().getAttribute('aria-checked')).toBe('false');
    expect(saveCustomParameters).toHaveBeenCalledOnceWith(
      preparation.config.uuid,
      { repeat_coffee_parameters: { grind_size: false } },
    );
  });

  it('has a line for each choice instead of columns at large text', async () => {
    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    await render(method(false));

    expect(element.querySelector('table')).toBeNull();
    const first = element.querySelector('li');
    expect(words(first.querySelector('.field'))).toBe(de.BREW_DATA_BEAN_TYPE);
    expect(first.querySelector('button')?.getAttribute('aria-label')).toBe(
      'Bohnensorte beim Wiederholen übernehmen',
    );
  });
});
