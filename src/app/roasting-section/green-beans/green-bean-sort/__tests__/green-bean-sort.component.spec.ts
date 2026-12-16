import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { BEAN_SORT_AFTER } from '../../../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../../../enums/beans/beanSortOrder';
import { IBeanPageSort } from '../../../../../interfaces/bean/iBeanPageSort';
import { GreenBeanSortComponent } from '../green-bean-sort.component';

const UNSORTED: IBeanPageSort = {
  sort_order: BEAN_SORT_ORDER.UNKOWN,
  sort_after: BEAN_SORT_AFTER.UNKOWN,
};

describe('GreenBeanSortComponent', () => {
  let dismiss: jasmine.Spy;
  let fixture: ComponentFixture<GreenBeanSortComponent>;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [GreenBeanSortComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
  });

  async function open(sort: IBeanPageSort = UNSORTED): Promise<void> {
    fixture = TestBed.createComponent(GreenBeanSortComponent);
    fixture.componentRef.setInput('bean_filter', sort);
    fixture.autoDetectChanges();
    await fixture.whenStable();
  }

  function items(): HTMLElement[] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        'ion-item[aria-pressed]',
      ),
    ];
  }

  const labels = () => items().map((each) => each.textContent.trim());

  /** The texts of the chosen items. */
  const chosen = () =>
    items()
      .filter((each) => each.getAttribute('aria-pressed') === 'true')
      .map((each) => each.textContent.trim());

  async function tap(label: string): Promise<void> {
    items()
      .find((each) => each.textContent.trim() === label)
      .click();
    await fixture.whenStable();
  }

  it('offers the directions and the criteria as buttons, none chosen', async () => {
    await open();

    expect(labels()).toEqual([
      'ASCENDING',
      'DESCENDING',
      'BEAN_SORT_NAME_OF_BEAN',
      'BEAN_SORT_CREATION_DATE',
      'BEAN_SORT_PURCHASE_DATE',
    ]);
    expect(chosen()).toEqual([]);
    expect(items().every((each) => each.tabIndex === 0)).toBeTrue();
    expect(
      items()
        .filter((each) => each.classList.contains('ion-margin-top'))
        .map((each) => each.textContent.trim()),
    ).toEqual(['BEAN_SORT_CREATION_DATE', 'BEAN_SORT_PURCHASE_DATE']);
  });

  it('shows the sort it was opened with as chosen, like the outline', async () => {
    await open({
      sort_after: BEAN_SORT_AFTER.PURCHASE_DATE,
      sort_order: BEAN_SORT_ORDER.DESCENDING,
    });

    expect(chosen()).toEqual(['DESCENDING', 'BEAN_SORT_PURCHASE_DATE']);
    expect(
      items()
        .filter((each) => each.classList.contains('active'))
        .map((each) => each.textContent.trim()),
    ).toEqual(['DESCENDING', 'BEAN_SORT_PURCHASE_DATE']);
  });

  it('sorts ascending by a criterion and by name in a direction chosen alone', async () => {
    await open();
    await tap('BEAN_SORT_CREATION_DATE');
    expect(chosen()).toEqual(['ASCENDING', 'BEAN_SORT_CREATION_DATE']);

    await open();
    await tap('DESCENDING');
    expect(chosen()).toEqual(['DESCENDING', 'BEAN_SORT_NAME_OF_BEAN']);
  });

  it('applies the sort chosen and leaves the given one as it was', async () => {
    const given = { ...UNSORTED };
    await open(given);
    await tap('BEAN_SORT_PURCHASE_DATE');

    fixture.componentInstance.useFilter();

    expect(dismiss).toHaveBeenCalledOnceWith(
      {
        bean_filter: {
          sort_after: BEAN_SORT_AFTER.PURCHASE_DATE,
          sort_order: BEAN_SORT_ORDER.ASCENDING,
        },
      },
      undefined,
      GreenBeanSortComponent.COMPONENT_ID,
    );
    expect(given).toEqual(UNSORTED);
  });

  it('resets to no sort', async () => {
    await open({
      sort_after: BEAN_SORT_AFTER.NAME,
      sort_order: BEAN_SORT_ORDER.DESCENDING,
    });

    fixture.componentInstance.resetFilter();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { bean_filter: UNSORTED },
      undefined,
      GreenBeanSortComponent.COMPONENT_ID,
    );
  });
});
