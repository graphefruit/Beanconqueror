import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { BeanListViewParameter } from '../../../classes/parameter/beanListViewParameter';
import { Settings } from '../../../classes/settings/settings';
import { Announcer } from '../../../services/a11y/announcer.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import {
  BEAN_CARD_KEYS,
  BeanCardKey,
  BeanFieldSetting,
} from '../../../stores/beans/bean-field-rows-rules';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { FieldsBeansPage } from '../fields-beans.page';

describe('FieldsBeansPage', () => {
  let change: jasmine.Spy;
  let announce: jasmine.Spy;
  let settings: ReturnType<typeof signal<Settings>>;
  const route = { snapshot: { data: {} as Record<string, unknown> } };

  function onCard(keys: readonly BeanCardKey[]): void {
    const card = new BeanListViewParameter();
    for (const key of BEAN_CARD_KEYS) {
      card[key] = keys.includes(key);
    }
    const next = new Settings();
    next.bean_visible_list_view_parameters = card;
    settings.set(next);
  }

  async function render(
    setting: BeanFieldSetting,
  ): Promise<ComponentFixture<FieldsBeansPage>> {
    route.snapshot.data = { setting };
    const fixture = TestBed.createComponent(FieldsBeansPage);
    await fixture.whenStable();
    return fixture;
  }

  function element(fixture: ComponentFixture<unknown>): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }
  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const toggles = (fixture: ComponentFixture<unknown>) => [
    ...element(fixture).querySelectorAll('ion-toggle'),
  ];
  const collapse = (fixture: ComponentFixture<unknown>) =>
    element(fixture).querySelector<HTMLElement>('#bean-fields-off-head');

  beforeEach(() => {
    change = jasmine.createSpy('change').and.resolveTo(true);
    announce = jasmine.createSpy('announce');
    settings = signal(new Settings());
    TestBed.configureTestingModule({
      imports: [FieldsBeansPage],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ActivatedRoute, useValue: route },
        { provide: SettingsStore, useValue: { settings } },
        { provide: SettingsCommands, useValue: { change } },
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        { provide: Announcer, useValue: { announce } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  it('shows the values on the card, those never on it collapsed', async () => {
    onCard(['roaster', 'country', 'weight']);
    const fixture = await render('bean_visible_list_view_parameters');

    expect(
      words(element(fixture).querySelector('[role="heading"][aria-level="1"]')),
    ).toBe(de.FIELDS_BEANS_CARD);
    expect(words(element(fixture).querySelector('h2'))).toBe(
      `${de.FIELDS_BEANS_CARD} · 3`,
    );
    expect(toggles(fixture).map(words)).toEqual([
      de.BEAN_DATA_ROASTER,
      de.BEAN_DATA_COUNTRY,
      de.BEAN_SORT_WEIGHT_REMAINING,
    ]);
    expect(collapse(fixture).getAttribute('role')).toBe('button');
    expect(collapse(fixture).getAttribute('aria-expanded')).toBe('false');
    expect(words(collapse(fixture))).toBe(
      `${de.FIELDS_NEVER_ON_CARD} · ${BEAN_CARD_KEYS.length - 3}`,
    );
    expect(element(fixture).querySelector('ion-searchbar')).toBeNull();
  });

  it('opens the values off with a search for their names', async () => {
    onCard(['roaster']);
    const fixture = await render('bean_visible_list_view_parameters');

    collapse(fixture).click();
    await fixture.whenStable();
    expect(collapse(fixture).getAttribute('aria-expanded')).toBe('true');
    expect(toggles(fixture).length).toBe(BEAN_CARD_KEYS.length);

    const search = element(fixture).querySelector('ion-searchbar');
    search.dispatchEvent(
      new CustomEvent('ionInput', { detail: { value: 'bohnenALTER' } }),
    );
    await fixture.whenStable();
    expect(toggles(fixture).slice(1).map(words)).toEqual([
      de.BEAN_SORT_BEAN_AGE,
    ]);
  });

  it('searches the names in the language of the app after a change', async () => {
    onCard(['roaster']);
    const fixture = await render('bean_visible_list_view_parameters');
    collapse(fixture).click();
    await fixture.whenStable();
    element(fixture)
      .querySelector('ion-searchbar')
      .dispatchEvent(
        new CustomEvent('ionInput', { detail: { value: 'bean age' } }),
      );
    await fixture.whenStable();
    expect(toggles(fixture).length).toBe(1);

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    await fixture.whenStable();

    expect(toggles(fixture).slice(1).map(words)).toEqual([
      en.BEAN_SORT_BEAN_AGE,
    ]);
  });

  it('says when the search finds no field', async () => {
    onCard(['roaster']);
    const fixture = await render('bean_visible_list_view_parameters');
    collapse(fixture).click();
    await fixture.whenStable();

    element(fixture)
      .querySelector('ion-searchbar')
      .dispatchEvent(
        new CustomEvent('ionInput', { detail: { value: ' zzzz ' } }),
      );
    await fixture.whenStable();

    expect(toggles(fixture).length).toBe(1);
    const status = element(fixture).querySelector('[role="status"]');
    expect(words(status)).toBe('Kein Feld zu „zzzz“ gefunden.');
  });

  it('moves the focus with a switched value and says its new place', async () => {
    // Still being stored: the value shows at its new place meanwhile.
    change.and.returnValue(new Promise(() => undefined));
    onCard(['roaster', 'country']);
    const fixture = await render('bean_visible_list_view_parameters');
    collapse(fixture).click();
    await fixture.whenStable();

    const country = () =>
      element(fixture).querySelector<HTMLElement>('#bean-field-country');
    country().dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: false } }),
    );
    await fixture.whenStable();

    await expectAsync(
      new Promise<void>((resolve) => {
        const check = () =>
          document.activeElement === country()
            ? resolve()
            : requestAnimationFrame(check);
        check();
      }),
    ).toBeResolved();
    expect(country().closest('#bean-fields-off')).not.toBeNull();
    expect(announce).toHaveBeenCalledOnceWith(
      `${de.BEAN_DATA_COUNTRY} jetzt: ${de.FIELDS_NEVER_ON_CARD} · ${BEAN_CARD_KEYS.length - 1}`,
    );
  });

  it('moves the focus to the collapsed values off when a value goes there', async () => {
    change.and.returnValue(new Promise(() => undefined));
    onCard(['roaster', 'country']);
    const fixture = await render('bean_visible_list_view_parameters');

    element(fixture)
      .querySelector('#bean-field-country')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: false } }),
      );
    await fixture.whenStable();
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(document.activeElement).toBe(collapse(fixture));
    expect(announce).toHaveBeenCalledOnceWith(
      `${de.BEAN_DATA_COUNTRY} jetzt: ${de.FIELDS_NEVER_ON_CARD} · ${BEAN_CARD_KEYS.length - 1}`,
    );
  });

  it('stores a switched value at once', async () => {
    onCard(['roaster']);
    const fixture = await render('bean_visible_list_view_parameters');
    collapse(fixture).click();
    await fixture.whenStable();

    const rating = toggles(fixture).find(
      (toggle) => words(toggle) === de.BREW_DATA_RATING,
    );
    rating.dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: true } }),
    );
    expect(change).toHaveBeenCalledOnceWith({
      bean_visible_list_view_parameters: { rating: true },
    });
  });

  it('locks the values off on a full card and says why', async () => {
    onCard(BEAN_CARD_KEYS.slice(0, 6));
    const fixture = await render('bean_visible_list_view_parameters');
    collapse(fixture).click();
    await fixture.whenStable();

    const all = toggles(fixture);
    expect(all.slice(0, 6).every((toggle) => !toggle.disabled)).toBeTrue();
    expect(all.slice(6).every((toggle) => toggle.disabled)).toBeTrue();
    expect(words(element(fixture).querySelector('.note'))).toBe(
      'Die Karte ist voll (6 von 6). Erst ein anderes Feld von der Karte nehmen.',
    );
  });

  it('says how many a stored card of more than six holds', async () => {
    const fixture = await render('bean_visible_list_view_parameters');

    expect(words(element(fixture).querySelector('.note'))).toBe(
      '9 auf der Karte, sie zeigt die ersten 6 mit Wert.',
    );
  });

  it('says the fields a bean always has in its form, without a switch', async () => {
    const fixture = await render('bean_manage_parameters');

    expect(
      words(element(fixture).querySelector('[role="heading"][aria-level="1"]')),
    ).toBe(de.FIELDS_BEANS_FORM);
    const always = [...element(fixture).querySelectorAll('.always')];
    expect(always.length).toBe(4);
    expect(words(always[0].closest('ion-item'))).toBe(
      `${de.BEAN_DATA_NAME} ${de.BEAN_DATA_NAME_TOOLTIP} ${de.PREPARATION_FIELDS_ALWAYS}`,
    );
    expect(words(collapse(fixture))).toContain(de.FIELDS_NOT_IN_FORM);
    expect(element(fixture).querySelector('.note')).toBeNull();
  });
});
