import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { storedPreparation } from '../../../stores/preparations/__tests__/preparation-fixtures';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { JUMP_TARGET_CLASS } from '../../settings/group/focus-setting';
import { FieldsPage } from '../fields.page';

describe('FieldsPage', () => {
  let entries: ReturnType<typeof signal<IPreparation[]>>;
  let editCustomParameters: jasmine.Spy;
  let focus: string | null;
  let settings: Settings;

  beforeEach(() => {
    focus = null;
    settings = new Settings();
    entries = signal<IPreparation[]>([]);
    editCustomParameters = jasmine
      .createSpy('editCustomParameters')
      .and.resolveTo();
    TestBed.configureTestingModule({
      imports: [FieldsPage],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            get snapshot() {
              return {
                queryParamMap: convertToParamMap(
                  focus === null ? {} : { focus },
                ),
              };
            },
          },
        },
        { provide: PreparationStore, useValue: { entries } },
        { provide: UIPreparationHelper, useValue: { editCustomParameters } },
        { provide: UIAnalytics, useValue: {} },
        {
          provide: BrewUsageStore,
          useValue: { byPreparation: signal(new Map()) },
        },
        {
          provide: SettingsStore,
          useValue: { settings: signal(settings) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  async function render(): Promise<ComponentFixture<FieldsPage>> {
    const fixture = TestBed.createComponent(FieldsPage);
    await fixture.whenStable();
    return fixture;
  }

  const rows = (fixture: ComponentFixture<unknown>) =>
    [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('ion-item'),
    ].map((item) => item.textContent?.replace(/\s+/g, ' ').trim());

  const heads = (fixture: ComponentFixture<unknown>) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('h2')].map(
      (head) => head.getAttribute('aria-label') ?? head.textContent?.trim(),
    );

  it('lists the template first, then the methods that follow it and those with own fields, each with its count', async () => {
    entries.set([
      storedPreparation('v', { name: 'V60', use_custom_parameters: true }),
      storedPreparation('c', {
        name: 'Chemex',
        type: PREPARATION_TYPES.CHEMEX,
      }),
      storedPreparation('a', {
        name: 'AeroPress',
        type: PREPARATION_TYPES.AEROPRESS,
      }),
    ]);
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent?.trim()).toBe(
      de.FIELDS_TITLE,
    );
    expect(heads(fixture)).toEqual([
      'Brühung',
      'Wie Vorlage: 2 Zubereitungen',
      'Eigene Felder: 1 Zubereitung',
      'Bohne',
    ]);
    const shown = rows(fixture);
    // A filter that follows the template has no first drip: one less than the template.
    expect(shown.slice(0, 3)).toEqual([
      'Vorlage 14 von 25 im Formular · nichts vorbelegt',
      'AeroPress 13 Felder',
      'Chemex 13 Felder',
    ]);
    expect(shown[3]).toMatch(/^V60 \d+ Felder$/);
    expect(element.querySelectorAll('ion-item app-thumb').length).toBe(4);
  });

  it('says what a new brew takes, and that it is as in the template only where own fields leave it to that one', async () => {
    settings.manage_parameters.set_last_coffee_brew = true;
    const own = storedPreparation('o', {
      name: 'Own',
      use_custom_parameters: true,
    });
    Object.assign(own.manage_parameters, { set_last_coffee_brew: true });
    entries.set([
      storedPreparation('v', { name: 'V60', type: PREPARATION_TYPES.V60 }),
      own,
      storedPreparation('p', { name: 'Plain', use_custom_parameters: true }),
    ]);
    const shown = rows(await render());

    expect(shown[0]).toBe('Vorlage 14 von 25 im Formular · 10 vorbelegt');
    expect(shown[1]).toBe('V60 13 Felder · 9 vorbelegt');
    expect(shown[2]).toMatch(/^Own \d+ Felder · \d+ vorbelegt$/);
    expect(shown[3]).toMatch(
      /^Plain \d+ Felder · \d+ vorbelegt nach der Vorlage$/,
    );
  });

  it('ends the chevron of a row as far from the edge as its words begin', async () => {
    const element = (await render()).nativeElement as HTMLElement;
    const row = element.querySelector('ion-item');
    const chevron = () => row.shadowRoot?.querySelector('.item-detail-icon');
    for (let frame = 0; frame < 60 && !chevron(); frame++) {
      await new Promise((done) => requestAnimationFrame(done));
    }

    expect(getComputedStyle(chevron()).marginInlineEnd).toBe('0px');
  });

  it('has no group without a method: all with own fields, an archived one left out', async () => {
    const archived = storedPreparation('x', { name: 'Old press' });
    archived.finished = true;
    entries.set([
      archived,
      storedPreparation('v', { name: 'V60', use_custom_parameters: true }),
    ]);
    const fixture = await render();

    expect(heads(fixture)).toEqual([
      'Brühung',
      'Eigene Felder: 1 Zubereitung',
      'Bohne',
    ]);
    expect(rows(fixture).join()).not.toContain('Old press');
  });

  it('calls a method without a name by its type', async () => {
    entries.set([
      storedPreparation('v', { name: '', type: PREPARATION_TYPES.V60 }),
    ]);

    expect(rows(await render())[1]).toBe('V60 13 Felder');
  });

  it('says when the card of the bean is fuller than it has room for', async () => {
    Object.assign(settings.bean_visible_list_view_parameters, {
      url: true,
      cost: true,
      beanMix: true,
      roast: true,
      roast_range: true,
      bean_roasting_type: true,
      aromatics: true,
      rating: true,
      roaster: true,
    });

    expect(rows(await render()).at(-1)).toMatch(
      /^Auf der Karte Standard: \d+ Werte, Platz für 6$/,
    );
  });

  it('opens the fields of a method in its dialog', async () => {
    const v60 = storedPreparation('v', {
      name: 'V60',
      type: PREPARATION_TYPES.V60,
    });
    entries.set([v60]);
    const fixture = await render();

    (fixture.nativeElement as HTMLElement)
      .querySelectorAll<HTMLElement>('ion-item')[1]
      .click();

    expect(editCustomParameters).toHaveBeenCalledOnceWith(
      v60,
      undefined,
      'form',
    );
  });

  it('shows the template and the beans without methods, and opens them in the stack of its tab', async () => {
    const fixture = await render();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(
      true,
    );
    const element = fixture.nativeElement as HTMLElement;

    expect(heads(fixture)).toEqual(['Brühung', 'Bohne']);
    // The defaults from before: one more in standard than it has room for.
    expect(rows(fixture)).toEqual([
      'Vorlage 14 von 25 im Formular · nichts vorbelegt',
      `${de.FIELDS_BEANS_FORM} 24 Felder`,
      `${de.FIELDS_BEANS_CARD} Standard: 7 Werte, Platz für 6`,
    ]);
    const items = element.querySelectorAll<HTMLElement>('ion-item');
    const route = TestBed.inject(ActivatedRoute);
    items[0].click();
    items[2].click();
    expect(navigate.calls.allArgs()).toEqual([
      [['template'], { relativeTo: route }],
      [['beans/card'], { relativeTo: route }],
    ]);
  });

  it('says the methods and the beans anew when the language of the app changes', async () => {
    entries.set([
      storedPreparation('a', {
        name: 'AeroPress',
        type: PREPARATION_TYPES.AEROPRESS,
      }),
    ]);
    const fixture = await render();
    expect(rows(fixture)[1]).toBe('AeroPress 13 Felder');

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    await fixture.whenStable();

    expect(rows(fixture)).toEqual([
      'Template 14 of 25 in the form · none prefilled',
      'AeroPress 13 fields',
      `${en.FIELDS_BEANS_FORM} 24 fields`,
      `${en.FIELDS_BEANS_CARD} Standard: 7 values, room for 6`,
    ]);
  });

  it('opens at the fields of a bean when a bean way leads here', async () => {
    entries.set([
      storedPreparation('v', { name: 'V60', type: PREPARATION_TYPES.V60 }),
    ]);
    focus = 'fields.beans';
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    document.body.appendChild(element);

    try {
      await fixture.componentInstance.ionViewDidEnter();

      const row = element.querySelector('[id="fields.beans"]');
      expect(row?.textContent).toContain(de.FIELDS_BEANS_FORM);
      expect(row?.classList).toContain(JUMP_TARGET_CLASS);
    } finally {
      element.remove();
    }
  });
});
