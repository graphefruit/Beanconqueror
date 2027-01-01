import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import english from '../../../../assets/i18n/en.json';
import { accessibleName } from '../../../../test-utils/accessible-name';
import { hardwareBack } from '../../../../test-utils/hardware-back';
import {
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
} from '../filter-sheet.component';

const START: FilterState = {
  sort: 'name',
  reversed: false,
  only: [],
  picked: [],
};
const ROASTERS = Array.from({ length: 12 }, (_, at) => ({
  value: `roaster ${at}`,
  label: `Roaster ${at}`,
}));
const MODEL: FilterSheetModel = {
  sorts: [{ value: 'name', label: 'Name' }],
  orders: () => ['ascending', 'descending'],
  only: [],
  groups: [{ title: 'Roaster', options: ROASTERS }],
  facets: [
    {
      key: 'roast',
      title: 'Roast',
      options: [],
      text: (chosen) => (chosen.length > 0 ? `from ${chosen[0]}` : ''),
    },
  ],
  openFacet: () => Promise.resolve(['3']),
  result: () => '12 beans',
};

describe('the head and the pages of FilterSheetComponent', () => {
  let fixture: ComponentFixture<FilterSheetComponent>;

  let back: ReturnType<typeof hardwareBack>;

  const element = () => fixture.nativeElement as HTMLElement;
  const find = (selector: string) =>
    element().querySelector<HTMLElement>(selector);
  const rowOf = (title: string) =>
    [...element().querySelectorAll<HTMLElement>('ion-item.facet')].find(
      (row) => row.querySelector('.facet-title').textContent === title,
    );
  /** Tells the names of all in the head, in the order that they are read. */
  const head = () =>
    [...find('app-sheet-head').querySelectorAll('h1, button')].map(
      (part) => part.getAttribute('aria-label') ?? accessibleName(part),
    );

  async function tap(target: HTMLElement): Promise<void> {
    target.click();
    await fixture.whenStable();
  }

  /** The focus moves once Ionic has drawn, some frames later. */
  async function isFocused(target: HTMLElement): Promise<boolean> {
    for (let i = 0; i < 60 && document.activeElement !== target; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return document.activeElement === target;
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: {} },
      ],
    });
    TestBed.inject(TranslateService).setTranslation('en', english);
    TestBed.inject(TranslateService).use('en');
    back = hardwareBack();
    fixture = TestBed.createComponent(FilterSheetComponent);
    fixture.componentRef.setInput('model', MODEL);
    fixture.componentRef.setInput('state', START);
    document.body.append(element());
    await fixture.whenStable();
  });

  afterEach(() => element().remove());

  it('has the head of every sheet', () => {
    expect(head()).toEqual(['Sort and filter', 'Close']);
    expect(find('ion-header')).toBeNull();
  });

  it('leads to the page of a property and back, with the selection to clear on it', async () => {
    await tap(rowOf('Roaster'));
    expect(head()).toEqual(['Back to Sort and filter', 'Roaster', 'Close']);
    expect(await isFocused(find('app-sheet-head .back'))).toBeTrue();

    find('ion-checkbox').dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: true } }),
    );
    await fixture.whenStable();
    const clear = find('.foot .reset');
    expect(clear.textContent.trim()).toBe('Clear selection');
    await tap(clear);
    expect(
      element().querySelector<HTMLIonCheckboxElement>('ion-checkbox').checked,
    ).toBeFalse();
    // It is gone with the selection: the focus goes on to the button beside it.
    expect(find('.foot .reset')).toBeNull();
    expect(await isFocused(find('.foot .bq-primary'))).toBeTrue();

    await tap(find('app-sheet-head .back'));
    expect(head()).toEqual(['Sort and filter', 'Close']);
  });

  for (const way of ['Android back', 'Escape']) {
    it(`leads one level up with ${way}, and then leaves the sheet to Ionic`, async () => {
      // Ionic closes the sheet with a listener on the document.
      const ionic = jasmine.createSpy('ionic');
      document.addEventListener('keydown', ionic);
      const press = () => {
        if (way === 'Android back') {
          return back.press();
        }
        ionic.calls.reset();
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
        );
        return ionic.calls.any() ? 'passed on' : 'taken';
      };
      try {
        await tap(rowOf('Roaster'));
        expect(press()).toBe('taken');
        await fixture.whenStable();
        expect(head()).toEqual(['Sort and filter', 'Close']);
        expect(await isFocused(rowOf('Roaster'))).toBeTrue();
        expect(press()).toBe('passed on');
      } finally {
        document.removeEventListener('keydown', ionic);
      }
    });
  }

  it('says in words what is chosen of a property whose values are no options', async () => {
    const chosen = () =>
      rowOf('Roast').querySelector('.facet-chosen').textContent;
    expect(chosen()).toBe('All');

    await tap(rowOf('Roast'));

    expect(chosen()).toBe('from 3');
  });
});
