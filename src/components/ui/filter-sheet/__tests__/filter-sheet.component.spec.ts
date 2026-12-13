import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import {
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
} from '../filter-sheet.component';

const MODEL: FilterSheetModel = {
  sorts: [
    { value: 'lastUsed', label: 'Zuletzt benutzt' },
    { value: 'name', label: 'Name' },
  ],
  orders: (sort) =>
    sort === 'name'
      ? ['A bis Z', 'Z bis A']
      : ['Zuletzt benutzt zuerst', 'Am längsten unbenutzt zuerst'],
  shows: [
    { value: 'active', label: 'Aktiv', count: 7 },
    { value: 'archive', label: 'Archiv', count: 4 },
    { value: 'all', label: 'Alles', count: 11 },
  ],
  groups: [
    {
      title: 'Brühart',
      options: [
        { value: 'POUR_OVER', label: 'Handfilter' },
        { value: 'ESPRESSO', label: 'Espresso' },
      ],
    },
  ],
  defaults: { sort: 'lastUsed', reversed: false, show: 'active', picked: [] },
  result: (state) => `${state.picked.length + 7} Zubereitungen`,
};

describe('FilterSheetComponent', () => {
  let fixture: ComponentFixture<FilterSheetComponent>;
  let dismissed: { data: unknown; role: string }[];

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function chip(label: string): HTMLButtonElement {
    return [...element().querySelectorAll<HTMLButtonElement>('.chip')].find(
      (one) => one.textContent.trim() === label,
    );
  }

  /** The sheet in a modal, which it closes. */
  function inModal(): void {
    dismissed = [];
    const modal = document.createElement('ion-modal') as HTMLElement & {
      dismiss: (data: unknown, role: string) => Promise<boolean>;
    };
    modal.dismiss = (data, role) => {
      dismissed.push({ data, role });
      return Promise.resolve(true);
    };
    modal.appendChild(element());
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      LIST_FILTER_TITLE: 'Sortieren und filtern',
      LIST_FILTER_APPLY: '{{result}} anzeigen',
      LIST_FILTER_SHOW_BUTTON: 'Anzeigen',
    });
    translate.use('de');
    fixture = TestBed.createComponent(FilterSheetComponent);
    fixture.componentRef.setInput('model', MODEL);
    fixture.componentRef.setInput('state', MODEL.defaults);
    await settle();
    inModal();
  });

  it('is titled as the dialog and names the orders in the words of the sort', () => {
    expect(element().querySelector('h1').textContent.trim()).toBe(
      'Sortieren und filtern',
    );
    const orders = () =>
      [...element().querySelectorAll('.order ion-radio')].map((radio) =>
        radio.textContent.trim(),
      );
    expect(orders()).toEqual([
      'Zuletzt benutzt zuerst',
      'Am längsten unbenutzt zuerst',
    ]);
    expect(element().querySelector('.counts').textContent).toBe('7 · 4 · 11');
    expect(
      element().querySelectorAll('ion-segment-button')[1].textContent.trim(),
    ).toBe('Archiv, 4');
  });

  it('lets the title wrap and Reset move below it instead of cutting the title', () => {
    // ion-title keeps one line: at 200 % it was cut to "S…" beside Reset.
    // The wrapping itself is measured in e2e/water-list.spec.ts.
    expect(element().querySelector('ion-title')).toBeNull();
    const head = element().querySelector<HTMLElement>('ion-toolbar .head');
    expect(head.querySelector('h1')).not.toBeNull();
    expect(head.querySelector('ion-button.reset')).not.toBeNull();
  });

  it('resets the filters only once one is set, and keeps the sort', async () => {
    const reset = element().querySelector<HTMLElement & { disabled: boolean }>(
      'ion-button.reset',
    );
    expect(reset.disabled).toBeTrue();

    chip('Espresso').click();
    await settle();
    expect(chip('Espresso').getAttribute('aria-pressed')).toBe('true');
    expect(reset.disabled).toBeFalse();
    // "Show" in two words at most, what it shows above it (V5 3.2).
    const apply = element().querySelector('.foot ion-button');
    expect(apply.querySelector('[aria-hidden]').textContent).toBe('Anzeigen');
    expect(apply.querySelector('.visually-hidden').textContent).toBe(
      '8 Zubereitungen anzeigen',
    );
    expect(element().querySelector('.foot .result').textContent).toBe(
      '8 Zubereitungen',
    );
    expect(element().querySelector('[role="status"]').textContent).toBe(
      '8 Zubereitungen',
    );

    reset.click();
    await settle();
    expect(chip('Espresso').getAttribute('aria-pressed')).toBe('false');
  });

  it('closes with the state chosen by its button, without one by ×', async () => {
    chip('Handfilter').click();
    await settle();
    element()
      .querySelector('ion-radio-group')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { value: 'name' } }),
      );
    element()
      .querySelectorAll('ion-radio-group')[1]
      .dispatchEvent(new CustomEvent('ionChange', { detail: { value: '1' } }));
    element()
      .querySelector('ion-segment')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { value: 'all' } }),
      );
    await settle();

    element().querySelector<HTMLElement>('.foot ion-button').click();
    await settle();
    const chosen: FilterState = {
      sort: 'name',
      reversed: true,
      show: 'all',
      picked: ['POUR_OVER'],
    };
    expect(dismissed).toEqual([{ data: chosen, role: 'apply' }]);

    element().querySelector<HTMLElement>('ion-buttons ion-button').click();
    await settle();
    expect(dismissed[1]).toEqual({ data: undefined, role: 'cancel' });
  });

  it('opens as a sheet on a phone and as a dialog on a tablet', async () => {
    const modal = {
      present: () => Promise.resolve(),
      onWillDismiss: () =>
        Promise.resolve({ data: MODEL.defaults, role: 'apply' }),
    };
    const controller = jasmine.createSpyObj<ModalController>(
      'ModalController',
      { create: Promise.resolve(modal as unknown as HTMLIonModalElement) },
    );

    expect(
      await FilterSheetComponent.open(controller, false, MODEL, MODEL.defaults),
    ).toEqual(MODEL.defaults);
    expect(controller.create.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({
        breakpoints: [0, 1],
        cssClass: ['bq-sheet', 'bq-sheet--tall'],
      }),
    );
    // Without filters as high as its content (V5 T2).
    await FilterSheetComponent.open(
      controller,
      false,
      { ...MODEL, groups: [] },
      MODEL.defaults,
    );
    expect(controller.create.calls.mostRecent().args[0].cssClass).toBe(
      'bq-sheet',
    );

    modal.onWillDismiss = () =>
      Promise.resolve({ data: undefined, role: 'backdrop' });
    expect(
      await FilterSheetComponent.open(controller, true, MODEL, MODEL.defaults),
    ).toBeUndefined();
    expect(
      controller.create.calls.mostRecent().args[0].breakpoints,
    ).toBeUndefined();
  });

  it('puts "Set sort order" in place of the order for the custom sort, which closes to open its page', async () => {
    fixture.componentRef.setInput('model', {
      ...MODEL,
      sorts: [...MODEL.sorts, { value: 'own', label: 'Eigene Sortierung' }],
      arrange: { sort: 'own', label: 'Sortierung festlegen' },
    });
    await settle();
    expect(element().querySelector('.arrange')).toBeNull();

    element()
      .querySelector('ion-radio-group')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { value: 'own' } }),
      );
    await settle();

    expect(element().querySelector('fieldset.order')).toBeNull();
    const arrange = element().querySelector<HTMLElement>('.arrange');
    expect(arrange.textContent.trim()).toBe('Sortierung festlegen');
    arrange.click();
    await settle();
    expect(dismissed).toEqual([
      {
        data: {
          sort: 'own',
          reversed: false,
          show: 'active',
          picked: [],
          arrange: true,
        },
        role: 'apply',
      },
    ]);
  });
});
