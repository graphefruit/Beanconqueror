import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { storedPreparation } from '../../../stores/preparations/__tests__/preparation-fixtures';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { CARD_VIEWS_LINK } from '../card-views-link';
import { CardViewsPage } from '../card-views.page';

describe('CardViewsPage', () => {
  let entries: ReturnType<typeof signal<IPreparation[]>>;
  let usage: ReturnType<typeof signal<Map<string, unknown>>>;
  let editCustomParameters: jasmine.Spy;
  let settings: Settings;

  const own = (uuid: string, name: string) =>
    storedPreparation(uuid, { name, use_custom_parameters: true });
  const template = (uuid: string, name: string) =>
    storedPreparation(uuid, {
      name,
      type: PREPARATION_TYPES.V60,
      use_custom_parameters: false,
    });

  beforeEach(() => {
    settings = new Settings();
    entries = signal<IPreparation[]>([]);
    usage = signal(new Map());
    editCustomParameters = jasmine
      .createSpy('editCustomParameters')
      .and.resolveTo();
    TestBed.configureTestingModule({
      imports: [CardViewsPage],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: PreparationStore, useValue: { entries } },
        { provide: BrewUsageStore, useValue: { byPreparation: usage } },
        {
          provide: SettingsStore,
          useValue: { settings: signal(settings) },
        },
        { provide: UIPreparationHelper, useValue: { editCustomParameters } },
        { provide: UIAnalytics, useValue: {} },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  async function render() {
    const fixture = TestBed.createComponent(CardViewsPage);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const rows = () =>
      [...element.querySelectorAll('ion-item')].map((item) => ({
        name: item.querySelector('ion-label')?.firstChild?.textContent?.trim(),
        state: (
          item.querySelector('.bq-state [aria-hidden]') ??
          item.querySelector('.bq-state')
        )?.textContent?.trim(),
        said: item
          .querySelector('.bq-state .visually-hidden')
          ?.textContent?.trim(),
      }));
    return { fixture, element, rows };
  }

  it('lists the template first, then the methods in their groups, each with how full its card is', async () => {
    entries.set([
      own('e', 'Espresso'),
      template('v', 'V60 02'),
      template('k', 'Kalita Wave'),
    ]);
    usage.set(
      new Map([
        ['e', {}],
        ['v', {}],
      ]),
    );
    const { element, rows } = await render();

    expect(element.querySelector('h1')?.textContent?.trim()).toBe(
      de.CARD_VIEWS_TITLE,
    );
    expect(element.querySelector('.bq-lead')).toBeNull();
    expect(
      [...element.querySelectorAll('h2')].map((head) =>
        head.getAttribute('aria-label'),
      ),
    ).toEqual(['Wie Vorlage: 2 Zubereitungen', 'Eigene Felder: 1 Zubereitung']);
    // As delivered before, standard holds more than it has room for.
    const over = 'Standard: 9 Werte, Platz für 6';
    expect(rows()).toEqual([
      {
        name: de.FIELDS_TEMPLATE,
        state: 'Gilt für Kalita Wave und V60 02',
        said: 'Gilt für Kalita Wave und V60 02',
      },
      {
        name: 'Kalita Wave',
        state: `${over} · noch keine Brühung`,
        said: undefined,
      },
      { name: 'V60 02', state: over, said: undefined },
      // The quantity of an espresso is in compact, the water is no value of its card.
      {
        name: 'Espresso',
        state: 'Standard: 8 Werte, Platz für 6',
        said: undefined,
      },
    ]);
  });

  it('counts the card of the template for a method that follows it, and that of its own otherwise', async () => {
    const few = (values: object) =>
      Object.fromEntries(
        Object.keys(values).map((key) => [
          key,
          ['rating', 'mill', 'grind_size'].includes(key),
        ]),
      );
    Object.assign(
      settings.visible_list_view_parameters,
      few(settings.visible_list_view_parameters),
    );
    const espresso = own('e', 'Espresso');
    Object.assign(
      espresso.visible_list_view_parameters,
      few(espresso.visible_list_view_parameters),
      { mill: false },
    );
    entries.set([espresso, template('v', 'V60 02')]);
    usage.set(
      new Map([
        ['e', {}],
        ['v', {}],
      ]),
    );
    const { rows } = await render();

    expect(
      rows()
        .slice(1)
        .map((row) => row.state),
    ).toEqual(['Standard 3 von 6', 'Standard 2 von 6']);
  });

  it('counts the methods of the template from three on, and names them all to screen readers', async () => {
    entries.set([
      template('a', 'AeroPress'),
      template('k', 'Kalita Wave'),
      template('v', 'V60 02'),
    ]);
    const { rows } = await render();

    expect(rows()[0]).toEqual({
      name: de.FIELDS_TEMPLATE,
      state: 'Gilt für 3 Zubereitungen',
      said: 'Gilt für AeroPress, Kalita Wave und V60 02',
    });
  });

  it('calls a method without a name by its type in the line of the template, too', async () => {
    entries.set([template('u', ' '), template('k', 'Kalita Wave')]);
    const { rows } = await render();
    const { state, said } = rows()[0];

    expect([state, said]).toEqual([
      'Gilt für V60 und Kalita Wave',
      'Gilt für V60 und Kalita Wave',
    ]);
  });

  it('says when the template applies to no method', async () => {
    entries.set([own('e', 'Espresso')]);
    const { rows } = await render();

    expect(rows()[0].state).toBe(de.CARD_VIEWS_TEMPLATE_FOR_NONE);
  });

  it('opens a method at the tab of the card, and the template in this stack', async () => {
    const espresso = own('e', 'Espresso');
    entries.set([espresso]);
    const { element } = await render();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(
      true,
    );
    const items = element.querySelectorAll<HTMLElement>('ion-item');

    items[1].click();
    items[0].click();

    expect(editCustomParameters).toHaveBeenCalledOnceWith(
      espresso,
      undefined,
      'card',
    );
    expect(navigate).toHaveBeenCalledOnceWith(['template'], {
      relativeTo: TestBed.inject(ActivatedRoute),
    });
  });

  it('is reached by its link in the stack of the brews', () => {
    expect(CARD_VIEWS_LINK).toBe('/home/brews/card-views');
  });
});
