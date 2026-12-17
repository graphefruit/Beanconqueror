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
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { storedPreparation } from '../../../stores/preparations/__tests__/preparation-fixtures';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { JUMP_TARGET_CLASS } from '../../settings/group/focus-setting';
import { FieldsPage } from '../fields.page';

describe('FieldsPage', () => {
  let entries: ReturnType<typeof signal<IPreparation[]>>;
  let editCustomParameters: jasmine.Spy;
  let focus: string | null;

  beforeEach(() => {
    focus = null;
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
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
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

  it('is named "Fields" and lists each method with its fields, then the template for those without', async () => {
    entries.set([
      storedPreparation('v', { name: 'V60', use_custom_parameters: true }),
      storedPreparation('a', { name: 'AeroPress' }),
      storedPreparation('c', { name: 'Chemex' }),
    ]);
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;

    expect(
      element
        .querySelector('[role="heading"][aria-level="1"]')
        ?.textContent?.trim(),
    ).toBe(de.FIELDS_TITLE);
    expect(element.querySelector('app-section-title')?.textContent).toContain(
      de.PREPARATION_LIST_TITLE,
    );
    const shown = rows(fixture);
    expect(shown[0]).toBe(`AeroPress ${de.PREPARATION_DETAIL_FIELDS_TEMPLATE}`);
    expect(shown[2]).toMatch(/^V60 \d+ von 25 im Formular$/);
    expect(shown[3]).toBe(`${de.FIELDS_TEMPLATE} gilt für AeroPress, Chemex`);
  });

  it('opens the fields of a method in its dialog', async () => {
    const v60 = storedPreparation('v', { name: 'V60' });
    entries.set([v60]);
    const fixture = await render();

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('ion-item')
      ?.click();

    expect(editCustomParameters).toHaveBeenCalledOnceWith(v60);
  });

  it('shows the template and the beans without methods, and opens them in the stack of its tab', async () => {
    const fixture = await render();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(
      true,
    );
    const element = fixture.nativeElement as HTMLElement;

    expect(
      [...element.querySelectorAll('app-section-title')].map((title) =>
        title.textContent?.trim(),
      ),
    ).toEqual([de.NAV_BEANS]);
    // The defaults: the card holds more than six values from before.
    expect(rows(fixture)).toEqual([
      `${de.FIELDS_TEMPLATE} gilt für keine Zubereitung`,
      `${de.FIELDS_BEANS_FORM} 24 Felder`,
      `${de.FIELDS_BEANS_CARD} 9 Werte`,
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
    entries.set([storedPreparation('a', { name: 'AeroPress' })]);
    const fixture = await render();
    expect(rows(fixture)[0]).toBe(
      `AeroPress ${de.PREPARATION_DETAIL_FIELDS_TEMPLATE}`,
    );

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    await fixture.whenStable();

    expect(rows(fixture)).toEqual([
      `AeroPress ${en.PREPARATION_DETAIL_FIELDS_TEMPLATE}`,
      `${en.FIELDS_TEMPLATE} applies to AeroPress`,
      `${en.FIELDS_BEANS_FORM} 24 fields`,
      `${en.FIELDS_BEANS_CARD} 9 values`,
    ]);
  });

  it('opens at the fields of a bean when a bean way leads here', async () => {
    entries.set([storedPreparation('v', { name: 'V60' })]);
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
