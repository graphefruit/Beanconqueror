import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, ModalOptions } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import english from '../../../../assets/i18n/en.json';
import { accessibleName } from '../../../../test-utils/accessible-name';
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

describe('FilterSheetComponent over a sheet of a brew', () => {
  let fixture: ComponentFixture<FilterSheetComponent>;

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
    fixture = TestBed.createComponent(FilterSheetComponent);
    fixture.componentRef.setInput('model', MODEL);
    fixture.componentRef.setInput('state', START);
    fixture.componentRef.setInput('flat', true);
    document.body.append(element());
    await fixture.whenStable();
  });

  afterEach(() => element().remove());

  it('opens with the look of that, and without a grip', async () => {
    let opened: ModalOptions | undefined;
    const modals = {
      create: (options: ModalOptions) => {
        opened = options;
        return Promise.resolve({
          present: () => Promise.resolve(),
          onWillDismiss: () => Promise.resolve({ data: START, role: 'apply' }),
        });
      },
    } as unknown as ModalController;

    await FilterSheetComponent.open(modals, false, MODEL, START, {
      flat: true,
    });

    expect(opened.cssClass).toEqual([
      'bq-sheet',
      'bq-sheet--tall',
      'bq-sheet--flat',
    ]);
    expect(opened.handle).toBeFalse();
    expect(opened.componentProps).toEqual({
      model: MODEL,
      state: START,
      flat: true,
    });
  });

  it('has the head of these sheets', () => {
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
    const clear = find('.reset-line ion-button');
    expect(clear.textContent.trim()).toBe('Clear selection');
    await tap(clear);
    expect(
      element().querySelector<HTMLIonCheckboxElement>('ion-checkbox').checked,
    ).toBeFalse();

    await tap(find('app-sheet-head .back'));
    expect(head()).toEqual(['Sort and filter', 'Close']);
  });

  it('says in words what is chosen of a property whose values are no options', async () => {
    const chosen = () =>
      rowOf('Roast').querySelector('.facet-chosen').textContent;
    expect(chosen()).toBe('All');

    await tap(rowOf('Roast'));

    expect(chosen()).toBe('from 3');
  });
});
