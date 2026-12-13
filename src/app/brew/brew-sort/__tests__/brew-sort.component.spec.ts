import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { BREW_SORT_AFTER } from '../../../../enums/brews/brewSortAfter';
import { BREW_SORT_ORDER } from '../../../../enums/brews/brewSortOrder';
import { BrewSortComponent } from '../brew-sort.component';

describe('BrewSortComponent', () => {
  it('hands back the order chosen with the keyboard and applying', () => {
    const dismiss = jasmine.createSpy('dismiss');
    TestBed.configureTestingModule({
      imports: [BrewSortComponent],
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    const fixture = TestBed.createComponent(BrewSortComponent);
    fixture.componentRef.setInput('brew_sort', {
      sort_after: BREW_SORT_AFTER.BREW_DATE,
      sort_order: BREW_SORT_ORDER.DESCENDING,
    });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    const item = (name: string) =>
      [
        ...element.querySelectorAll<HTMLElement>('ion-item[role="button"]'),
      ].find((found) => found.textContent.trim() === name);
    expect(item('Creation Date').getAttribute('aria-pressed')).toBe('true');
    expect(item('Bean name').getAttribute('aria-pressed')).toBe('false');

    item('Bean name').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter' }),
    );
    fixture.detectChanges();
    expect(item('Bean name').getAttribute('aria-pressed')).toBe('true');
    expect(item('Creation Date').getAttribute('aria-pressed')).toBe('false');
    [...element.querySelectorAll<HTMLElement>('ion-button')]
      .find((button) => button.textContent.trim() === 'Apply filter')
      .click();

    expect(dismiss).toHaveBeenCalledOnceWith(
      {
        brew_sort: {
          sort_after: BREW_SORT_AFTER.BEAN_NAME,
          sort_order: BREW_SORT_ORDER.DESCENDING,
        },
      },
      undefined,
      BrewSortComponent.COMPONENT_ID,
    );
  });
});

describe('BrewSortComponent closed or reset', () => {
  let dismiss: jasmine.Spy;
  let component: BrewSortComponent;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [BrewSortComponent],
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
    const fixture = TestBed.createComponent(BrewSortComponent);
    fixture.componentRef.setInput('brew_sort', {
      sort_after: BREW_SORT_AFTER.UNKOWN,
      sort_order: BREW_SORT_ORDER.UNKOWN,
    });
    component = fixture.componentInstance;
  });

  it('hands back nothing when closed', () => {
    component.setSortOrder(BREW_SORT_ORDER.ASCENDING);
    component.dismiss();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { brew_sort: undefined },
      undefined,
      BrewSortComponent.COMPONENT_ID,
    );
  });

  it('hands back the newest first when reset', () => {
    component.setSortAfter(BREW_SORT_AFTER.RATING);
    component.resetFilter();

    expect(dismiss).toHaveBeenCalledOnceWith(
      {
        brew_sort: {
          sort_after: BREW_SORT_AFTER.BREW_DATE,
          sort_order: BREW_SORT_ORDER.DESCENDING,
        },
      },
      undefined,
      BrewSortComponent.COMPONENT_ID,
    );
  });
});
