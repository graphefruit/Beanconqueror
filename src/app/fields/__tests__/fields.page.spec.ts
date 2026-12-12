import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { storedPreparation } from '../../../stores/preparations/__tests__/preparation-fixtures';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { FieldsPage } from '../fields.page';

describe('FieldsPage', () => {
  let entries: ReturnType<typeof signal<IPreparation[]>>;
  let editCustomParameters: jasmine.Spy;

  beforeEach(() => {
    entries = signal<IPreparation[]>([]);
    editCustomParameters = jasmine
      .createSpy('editCustomParameters')
      .and.resolveTo();
    TestBed.configureTestingModule({
      imports: [FieldsPage, TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: PreparationStore, useValue: { entries } },
        { provide: UIPreparationHelper, useValue: { editCustomParameters } },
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

  it('shows only the template without methods, and opens it', async () => {
    const fixture = await render();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(
      true,
    );

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('app-section-title'),
    ).toBeNull();
    expect(rows(fixture)).toEqual([
      `${de.FIELDS_TEMPLATE} gilt für keine Zubereitung`,
    ]);
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('ion-item')
      ?.click();
    expect(navigate).toHaveBeenCalledOnceWith(
      ['/home/profile/fields/template'],
      undefined,
    );
  });
});
