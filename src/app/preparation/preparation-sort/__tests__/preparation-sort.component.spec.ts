import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { PREPARATION_SORT_AFTER } from '../../../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../../../enums/preparations/preparationSortOrder';
import { IPreparationPageSort } from '../../../../interfaces/preparation/iPreparationPageSort';
import { PreparationSortComponent } from '../preparation-sort.component';

const UNSORTED: IPreparationPageSort = {
  sort_after: PREPARATION_SORT_AFTER.UNKNOWN,
  sort_order: PREPARATION_SORT_ORDER.UNKNOWN,
};

describe('PreparationSortComponent', () => {
  let dismiss: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [PreparationSortComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(sort: IPreparationPageSort) {
    const fixture = TestBed.createComponent(PreparationSortComponent);
    fixture.componentRef.setInput('preparation_sort', sort);
    await fixture.whenStable();
    return fixture;
  }

  /** The items to choose from, without those in the list headers. */
  const items = (element: HTMLElement) => [
    ...element.querySelectorAll<HTMLElement>('ion-item:not(.list-header-item)'),
  ];
  const choices = (element: HTMLElement) =>
    items(element).map((item) => [
      item.textContent?.trim(),
      item.classList.contains('active'),
    ]);

  it('names the sheet and marks the sort in use', async () => {
    const fixture = await render({
      sort_after: PREPARATION_SORT_AFTER.TYPE,
      sort_order: PREPARATION_SORT_ORDER.DESCENDING,
    });
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent?.trim()).toBe(
      en.A11Y.SORT_PREPARATIONS,
    );
    expect(
      [...element.querySelectorAll('[role="heading"][aria-level="2"]')].map(
        (heading) => heading.textContent?.trim(),
      ),
    ).toEqual([en.SORT_ORDER, en.SORT_AFTER]);
    expect(choices(element)).toEqual([
      [en.ASCENDING, false],
      [en.DESCENDING, true],
      [en.PREPARATION_SORT_NAME, false],
      [en.PREPARATION_SORT_TYPE, true],
    ]);
  });

  it('presets the other half of an empty sort and applies a copy', async () => {
    const sort = { ...UNSORTED };
    const fixture = await render(sort);
    const element = fixture.nativeElement as HTMLElement;

    items(element)[1].click();
    await fixture.whenStable();
    expect(fixture.componentInstance.filter()).toEqual({
      sort_order: PREPARATION_SORT_ORDER.DESCENDING,
      sort_after: PREPARATION_SORT_AFTER.NAME,
    });
    expect(items(element)[2].classList).toContain('active');

    fixture.componentInstance.filter.set({ ...UNSORTED });
    items(element)[3].click();
    expect(fixture.componentInstance.filter()).toEqual({
      sort_order: PREPARATION_SORT_ORDER.ASCENDING,
      sort_after: PREPARATION_SORT_AFTER.TYPE,
    });
    items(element)[1].click();

    fixture.componentInstance.useFilter();

    const applied = {
      sort_order: PREPARATION_SORT_ORDER.DESCENDING,
      sort_after: PREPARATION_SORT_AFTER.TYPE,
    };
    expect(dismiss).toHaveBeenCalledOnceWith(
      { preparation_sort: applied },
      undefined,
      PreparationSortComponent.COMPONENT_ID,
    );
    expect(dismiss.calls.mostRecent().args[0].preparation_sort).not.toBe(
      fixture.componentInstance.filter(),
    );
    expect(sort).toEqual(UNSORTED);
  });

  it('resets to no sort and applies it', async () => {
    const fixture = await render({
      sort_after: PREPARATION_SORT_AFTER.NAME,
      sort_order: PREPARATION_SORT_ORDER.ASCENDING,
    });

    fixture.componentInstance.resetFilter();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { preparation_sort: UNSORTED },
      undefined,
      PreparationSortComponent.COMPONENT_ID,
    );
  });
});
