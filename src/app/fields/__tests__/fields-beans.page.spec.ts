import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { BeanManageParameter } from '../../../classes/parameter/beanManageParameter';
import { Settings } from '../../../classes/settings/settings';
import { Announcer } from '../../../services/a11y/announcer.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { BeanFieldKey } from '../../../stores/beans/bean-field-rows-rules';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { FieldsBeansPage } from '../fields-beans.page';

describe('FieldsBeansPage', () => {
  let change: jasmine.Spy;
  let announce: jasmine.Spy;
  let settings: ReturnType<typeof signal<Settings>>;
  /** In the form `keys` and what a bean always needs. */
  function inForm(keys: readonly BeanFieldKey[]): void {
    const form = new BeanManageParameter();
    for (const key of Object.keys(form) as BeanFieldKey[]) {
      form[key] = keys.includes(key);
    }
    const next = new Settings();
    next.bean_manage_parameters = form;
    settings.set(next);
  }
  /** The fields off: the 22 fields of the form but the 4 it always has and `on`. */
  const offCount = (on: number) => 22 - 4 - on;

  async function render(): Promise<ComponentFixture<FieldsBeansPage>> {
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
  /** The name of each switch, without its hint. */
  const names = (fixture: ComponentFixture<unknown>) =>
    toggles(fixture).map((toggle) =>
      words(toggle.querySelector('.field-label')),
    );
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

  it('shows the fields in the form, those not in it collapsed', async () => {
    inForm(['buyDate', 'cost']);
    const fixture = await render();

    expect(words(element(fixture).querySelector('h2'))).toBe(
      `${de.FIELDS_BEANS_FORM} · 6`,
    );
    expect(names(fixture)).toEqual([de.BEAN_DATA_BUY_DATE, de.BEAN_DATA_COST]);
    expect(collapse(fixture).getAttribute('role')).toBe('button');
    expect(collapse(fixture).getAttribute('aria-expanded')).toBe('false');
    expect(words(collapse(fixture))).toBe(
      `${de.FIELDS_NOT_IN_FORM} · ${offCount(2)}`,
    );
    expect(element(fixture).querySelector('ion-searchbar')).toBeNull();
  });

  it('opens the fields off with a search for their names', async () => {
    inForm(['buyDate']);
    const fixture = await render();

    collapse(fixture).click();
    await fixture.whenStable();
    expect(collapse(fixture).getAttribute('aria-expanded')).toBe('true');
    expect(toggles(fixture).length).toBe(1 + offCount(1));

    const search = element(fixture).querySelector('ion-searchbar');
    search.dispatchEvent(
      new CustomEvent('ionInput', { detail: { value: 'KOSTEN' } }),
    );
    await fixture.whenStable();
    expect(names(fixture).slice(1)).toEqual([de.BEAN_DATA_COST]);
  });

  it('searches the names in the language of the app after a change', async () => {
    inForm(['buyDate']);
    const fixture = await render();
    collapse(fixture).click();
    await fixture.whenStable();
    element(fixture)
      .querySelector('ion-searchbar')
      .dispatchEvent(
        new CustomEvent('ionInput', { detail: { value: 'cost' } }),
      );
    await fixture.whenStable();
    expect(toggles(fixture).length).toBe(1);

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    await fixture.whenStable();

    expect(names(fixture).slice(1)).toEqual([en.BEAN_DATA_COST]);
  });

  it('says when the search finds no field', async () => {
    inForm(['buyDate']);
    const fixture = await render();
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
    inForm(['buyDate', 'cost']);
    const fixture = await render();
    collapse(fixture).click();
    await fixture.whenStable();

    const cost = () =>
      element(fixture).querySelector<HTMLElement>('#bean-field-cost');
    cost().dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: false } }),
    );
    await fixture.whenStable();

    await expectAsync(
      new Promise<void>((resolve) => {
        const check = () =>
          document.activeElement === cost()
            ? resolve()
            : requestAnimationFrame(check);
        check();
      }),
    ).toBeResolved();
    expect(cost().closest('#bean-fields-off')).not.toBeNull();
    expect(announce).toHaveBeenCalledOnceWith(
      `${de.BEAN_DATA_COST} jetzt: ${de.FIELDS_NOT_IN_FORM} · ${offCount(1)}`,
    );
  });

  it('moves the focus to the collapsed fields off when a field goes there', async () => {
    change.and.returnValue(new Promise(() => undefined));
    inForm(['buyDate', 'cost']);
    const fixture = await render();

    element(fixture)
      .querySelector('#bean-field-cost')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: false } }),
      );
    await fixture.whenStable();
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(document.activeElement).toBe(collapse(fixture));
    expect(announce).toHaveBeenCalledOnceWith(
      `${de.BEAN_DATA_COST} jetzt: ${de.FIELDS_NOT_IN_FORM} · ${offCount(1)}`,
    );
  });

  it('stores a switched field at once', async () => {
    inForm(['buyDate']);
    const fixture = await render();
    collapse(fixture).click();
    await fixture.whenStable();

    element(fixture)
      .querySelector('#bean-field-cost')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: true } }),
      );
    expect(change).toHaveBeenCalledOnceWith({
      bean_manage_parameters: { cost: true },
    });
  });

  it('says the fields a bean always has in its form, without a switch', async () => {
    const fixture = await render();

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
