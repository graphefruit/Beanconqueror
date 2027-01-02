import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import {
  ChoiceMultiSheetComponent,
  MultiChoiceSection,
} from '../../choice-multi-sheet/choice-multi-sheet.component';
import {
  FilterFacet,
  FilterSheetComponent,
  FilterSheetModel,
  FilterState,
  pickFacetValues,
} from '../filter-sheet.component';

/** Rows a property draws on its page: a button per value, named with its tick. */
@Component({
  selector: 'app-test-rows',
  template: `<p class="said">{{ query() }} | {{ pinned().join() }}</p>
    @for (value of values; track value) {
      <button type="button" class="value" (click)="toggle()(value)">
        {{ value }} {{ picked().includes(value) }}
      </button>
    }`,
})
class TestRowsComponent {
  public readonly picked = input<readonly string[]>([]);
  public readonly pinned = input<readonly string[]>([]);
  public readonly query = input('');
  public readonly toggle = input.required<(value: string) => void>();
  protected readonly values = ['b1', 'b2'];
}

const START: FilterState = {
  sort: 'lastUsed',
  reversed: false,
  only: [],
  picked: [],
};

const MODEL: FilterSheetModel = {
  sorts: [
    { value: 'lastUsed', label: 'Zuletzt benutzt' },
    { value: 'name', label: 'Name' },
  ],
  orders: (sort) =>
    sort === 'name'
      ? ['A bis Z', 'Z bis A']
      : ['Zuletzt benutzt zuerst', 'Am längsten unbenutzt zuerst'],
  only: [
    { value: 'favourite', label: 'Nur Favoriten', count: 2 },
    { value: 'archive', label: 'Archiv', count: 4 },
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
  result: (state) => `${state.picked.length + 7} Zubereitungen`,
};

describe('FilterSheetComponent', () => {
  let fixture: ComponentFixture<FilterSheetComponent>;
  let dismissed: { data: unknown; role: string }[];
  let modals: jasmine.SpyObj<ModalController>;
  /** What the sheet of a property closes with. */
  let picked: { data: unknown; role: string };

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function box(label: string): HTMLIonCheckboxElement {
    return [
      ...element().querySelectorAll<HTMLIonCheckboxElement>('ion-checkbox'),
    ].find((one) => one.querySelector('.label').textContent.trim() === label);
  }

  /** The button that sets back, which is there only while there is something to. */
  function reset(): HTMLElement | null {
    return element().querySelector<HTMLElement>('.foot .reset');
  }

  /** Ticks or unticks a box as a tap does. */
  function tick(label: string, checked: boolean): void {
    box(label).dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked } }),
    );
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
    picked = { data: undefined, role: 'cancel' };
    modals = jasmine.createSpyObj<ModalController>('ModalController', [
      'create',
    ]);
    modals.create.and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve(picked),
      } as unknown as HTMLIonModalElement),
    );
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      LIST_FILTER_TITLE: 'Sortieren und filtern',
      LIST_FILTER_APPLY: '{{result}} anzeigen',
      LIST_FILTER_RESET: 'Zurücksetzen',
      LIST_FILTER_SORT: 'Sortieren',
      LIST_FILTER_ORDER: 'Reihenfolge',
      LIST_FILTER_STATES: 'Filter',
      LIST_FILTER_SHOW: 'Zeigen',
      LIST_FILTER_SHOW_KEEP: 'Mindestens einer bleibt angehakt.',
      LIST_FILTER_ALL_VALUES: 'alle {{count}}',
      LIST_FILTER_BACK: 'Zurück zu Sortieren und filtern',
      LIST_FILTER_CLEAR_SELECTION: 'Auswahl aufheben',
      LIST_FILTER_SEARCH_VALUES: 'Werte durchsuchen',
      LIST_FILTER_SEARCH_NONE: 'Kein Wert passt zu „{{query}}“.',
    });
    translate.use('de');
    fixture = TestBed.createComponent(FilterSheetComponent);
    fixture.componentRef.setInput('model', MODEL);
    fixture.componentRef.setInput('state', START);
    await settle();
    inModal();
  });

  // The keys that the lists give the sheet for the words of its key.
  for (const [language, texts, verb] of [
    ['German', de, 'anzeigen'],
    ['English', en, 'Show'],
  ] as const) {
    it(`says the verb of its key once for every list (${language})`, async () => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('de', texts);
      const lists = [
        'BEAN_LIST_COUNT',
        'BREW_LIST_COUNT',
        'GRAPH_HITS',
        'GRAPH_LIST_COUNT',
        'GREEN_BEAN_LIST_COUNT',
        'MILL_LIST_COUNT',
        'PREPARATION_LIST_COUNT',
        'ROASTING_MACHINE_LIST_COUNT',
        'WATER_LIST_COUNT',
      ];
      for (const key of lists.flatMap((list) =>
        Object.keys(texts).filter((one) =>
          new RegExp(`^${list}_(ONE|TWO|FEW|MANY|OTHER|NONE)$`).test(one),
        ),
      )) {
        const result = translate.instant(key, { count: 5 }) as string;
        fixture.componentRef.setInput('model', {
          ...MODEL,
          result: () => result,
        });
        await settle();
        const words = element()
          .querySelector('ion-button.bq-primary')
          .textContent.trim();
        expect(words.split(verb).length - 1)
          .withContext(`${key}: ${words}`)
          .toBe(1);
      }
    });
  }

  it('is titled as the dialog and names the orders in the words of the sort', () => {
    expect(element().querySelector('h1').textContent.trim()).toBe(
      'Sortieren und filtern',
    );
    const orders = () =>
      [
        ...element().querySelectorAll(
          '[role=radiogroup][aria-label=Reihenfolge] [role=radio]',
        ),
      ].map((radio) => radio.textContent.trim());
    expect(orders()).toEqual([
      'Zuletzt benutzt zuerst',
      'Am längsten unbenutzt zuerst',
    ]);
  });

  it('offers the states of the list as boxes in the group "Filter", each with its count', () => {
    const group = element().querySelector('fieldset.states');
    expect(group.querySelector('legend').textContent.trim()).toBe('Filter');
    // Said in one piece, "Archiv, 4"; the count shows at the end of the row.
    expect(box('Archiv').querySelector('.visually-hidden').textContent).toBe(
      'Archiv, 4',
    );
    expect(box('Archiv').querySelector('.label').ariaHidden).toBe('true');
    expect(box('Archiv').querySelector('.count').textContent).toBe('4');
    expect(box('Archiv').querySelector('.count').ariaHidden).toBe('true');
    expect(box('Archiv').checked).toBeFalse();
  });

  it('leaves the head and the start of the sheet to the filters, with Reset before its button in the foot', async () => {
    const buttons = () =>
      [...element().querySelectorAll('ion-button')].map((button) =>
        button.textContent.trim(),
      );
    expect(buttons()).toEqual(['7 Zubereitungen anzeigen']);
    expect(
      element().querySelector('ion-content app-sheet-edge + *').tagName,
    ).toBe('FIELDSET');

    chip('Espresso').click();
    await settle();
    expect(buttons()).toEqual(['Zurücksetzen', '8 Zubereitungen anzeigen']);
    expect(reset().closest('.foot')).not.toBeNull();
  });

  it('resets the filters only once one is set, and keeps the sort', async () => {
    expect(reset()).toBeNull();

    chip('Espresso').click();
    await settle();
    expect(chip('Espresso').getAttribute('aria-pressed')).toBe('true');
    expect(reset()).not.toBeNull();
    expect(element().querySelector('[role="status"]').textContent).toBe(
      '8 Zubereitungen',
    );

    reset().click();
    await settle();
    expect(chip('Espresso').getAttribute('aria-pressed')).toBe('false');
    expect(reset()).toBeNull();

    tick('Archiv', true);
    await settle();
    expect(box('Archiv').checked).toBeTrue();
    expect(reset()).not.toBeNull();
    reset().click();
    await settle();
    expect(box('Archiv').checked).toBeFalse();
  });

  it('closes with the state chosen by its button, without one by ×', async () => {
    chip('Handfilter').click();
    await settle();
    element()
      .querySelector('ion-radio-group')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { value: 'name' } }),
      );
    await settle();
    element().querySelectorAll<HTMLElement>('.order [role=radio]')[1].click();
    tick('Archiv', true);
    tick('Nur Favoriten', true);
    tick('Nur Favoriten', false);
    await settle();

    element().querySelector<HTMLElement>('.foot .bq-primary').click();
    await settle();
    const chosen: FilterState = {
      sort: 'name',
      reversed: true,
      only: ['archive'],
      picked: ['POUR_OVER'],
      facets: {},
    };
    expect(dismissed).toEqual([{ data: chosen, role: 'apply' }]);

    element().querySelector<HTMLElement>('app-sheet-head .close').click();
    await settle();
    expect(dismissed[1]).toEqual({ data: undefined, role: 'cancel' });
  });

  it('names what a property has chosen and chooses in a sheet of its own', async () => {
    const opened: string[] = [];
    fixture.componentRef.setInput('model', {
      ...MODEL,
      openFacet: (facet: FilterFacet, chosen: readonly string[]) => {
        opened.push(`${facet.title}: ${chosen.join(', ')}`);
        const data = picked.data as { chosen?: string[] } | string | undefined;
        return Promise.resolve(
          data === undefined
            ? undefined
            : typeof data === 'string'
              ? [data]
              : data.chosen,
        );
      },
      facets: [
        {
          key: 'bean',
          title: 'Bohnensorte',
          options: [
            { value: 'b1', label: 'Kiambu AA' },
            { value: 'b2', label: 'Guji' },
          ],
        },
        {
          key: 'mill',
          title: 'Mühle',
          options: [{ value: 'm1', label: 'Comandante' }],
        },
      ],
    });
    fixture.componentRef.setInput('state', {
      ...START,
      facets: { bean: ['b2'] },
    });
    await settle();
    const rows = () =>
      [...element().querySelectorAll('.facet')].map(
        (row) =>
          `${row.querySelector('.facet-title').textContent} ${row.querySelector('.facet-chosen').textContent}`,
      );
    expect(rows()).toEqual(['Bohnensorte Guji', 'Mühle LIST_FILTER_ALL']);

    /** Chooses in the sheet of the property at `index` as `picked` says. */
    const choose = async (index: number) => {
      element().querySelectorAll<HTMLElement>('.facet')[index].click();
      await new Promise((resolve) => setTimeout(resolve));
      await settle();
    };
    picked = { data: { chosen: ['b1', 'b2'] }, role: 'choose' };
    await choose(0);
    expect(opened).toEqual(['Bohnensorte: b2']);
    expect(rows()[0]).toBe('Bohnensorte Kiambu AA, Guji');

    picked = { data: { chosen: ['m1'] }, role: 'choose' };
    await choose(1);
    expect(rows()[1]).toBe('Mühle Comandante');

    // Closed without a choice: nothing changes.
    picked = { data: undefined, role: 'backdrop' };
    await choose(0);
    expect(rows()[0]).toBe('Bohnensorte Kiambu AA, Guji');

    reset().click();
    await settle();
    expect(rows()).toEqual([
      'Bohnensorte LIST_FILTER_ALL',
      'Mühle LIST_FILTER_ALL',
    ]);
  });

  it('opens a property with rows of its own as a page of the sheet, and back', async () => {
    const opened: string[] = [];
    fixture.componentRef.setInput('model', {
      ...MODEL,
      openFacet: (facet: FilterFacet) => {
        opened.push(facet.key);
        return Promise.resolve(undefined);
      },
      facets: [
        {
          key: 'bean',
          title: 'Bohnensorte',
          options: Array.from({ length: 9 }, (_, at) => ({
            value: `b${at}`,
            label: `Bohne ${at}`,
          })),
          rows: TestRowsComponent,
        },
      ],
    });
    fixture.componentRef.setInput('state', {
      ...START,
      facets: { bean: ['b2'] },
    });
    await settle();
    const row = () => element().querySelector<HTMLElement>('ion-item.facet');
    expect(row().id).toBe('filter-sheet-facet-bean');
    expect(row().getAttribute('aria-haspopup')).toBeNull();
    const values = () =>
      [...element().querySelectorAll('.value')].map((value) =>
        value.textContent.trim(),
      );

    row().click();
    await settle();
    expect(opened).toEqual([]);
    expect(element().querySelector('h1').textContent.trim()).toBe(
      'Bohnensorte',
    );
    expect(element().querySelector('app-sheet-head .back')).not.toBeNull();
    // Its rows say themselves when nothing is found.
    expect(element().querySelector('p.none')).toBeNull();
    expect(element().querySelector('.said').textContent).toBe(' | b2');
    expect(values()).toEqual(['b1 false', 'b2 true']);

    element()
      .querySelector('ion-searchbar')
      .dispatchEvent(new CustomEvent('ionInput', { detail: { value: 'gu' } }));
    element().querySelector<HTMLElement>('.value').click();
    await settle();
    expect(element().querySelector('.said').textContent).toBe('gu | b2');
    expect(values()).toEqual(['b1 true', 'b2 true']);
    // The result counts what the page ticks.
    expect(
      element().querySelector('.foot .bq-primary').textContent.trim(),
    ).toBe('7 Zubereitungen anzeigen');

    expect(reset().textContent.trim()).toBe('Auswahl aufheben');
    reset().click();
    await settle();
    expect(values()).toEqual(['b1 false', 'b2 false']);
    expect(reset()).toBeNull();
    element().querySelector<HTMLElement>('.value').click();
    await settle();

    element().querySelector<HTMLElement>('app-sheet-head .back').click();
    await settle();
    expect(row().querySelector('.visually-hidden').textContent).toBe(
      'Bohnensorte, Bohne 1',
    );
    element().querySelector<HTMLElement>('.foot .bq-primary').click();
    await settle();
    expect(dismissed[0].data).toEqual(
      jasmine.objectContaining({ facets: { bean: ['b1'] } }),
    );
  });

  it('opens the sheet of a property with boxes, searchable from nine values', async () => {
    const words = {
      done: 'Fertig',
      search: 'Suchen',
      archived: 'Archiviert',
      none: (query: string) => `Nichts zu „${query}“`,
    };
    const facet: FilterFacet = {
      key: 'bean',
      title: 'Bohnensorte',
      options: Array.from({ length: 9 }, (_, index) => ({
        value: `b${index}`,
        label: `Bohne ${index}`,
        archived: index === 8,
      })),
    };
    picked = { data: { chosen: ['b1'] }, role: 'choose' };
    expect(await pickFacetValues(modals, false, facet, [], words)).toEqual([
      'b1',
    ]);
    const props = modals.create.calls.mostRecent().args[0].componentProps;
    expect(props).toEqual(
      jasmine.objectContaining({
        title: 'Bohnensorte',
        chosen: [],
        doneLabel: 'Fertig',
      }),
    );

    // With nine values the sheet shows its search, which needs a name and
    // the words for no hit; without them the sheet failed to render.
    const sheet = TestBed.createComponent(ChoiceMultiSheetComponent);
    for (const [key, value] of Object.entries(props)) {
      sheet.componentRef.setInput(key, value);
    }
    expect(() => sheet.detectChanges()).not.toThrow();
    expect(sheet.nativeElement.querySelectorAll('ion-checkbox').length).toBe(9);
    expect(props.searchName).toBe('Suchen, Bohnensorte');
    // The archived values under a head of their own.
    const heads = (sheet.nativeElement as HTMLElement).querySelectorAll('h2');
    expect([...heads].map((one) => one.textContent.trim())).toEqual([
      'Archiviert',
    ]);
    const sections = props.sections as MultiChoiceSection[];
    expect(sections[1].options.map((one) => one.value)).toEqual(['b8']);
    expect(props.none('x')).toBe('Nichts zu „x“');

    picked = { data: undefined, role: 'backdrop' };
    expect(
      await pickFacetValues(modals, true, facet, [], words),
    ).toBeUndefined();
  });

  it('chooses a range with a slider of two knobs, the whole range by default', async () => {
    fixture.componentRef.setInput('model', {
      ...MODEL,
      range: {
        title: 'Bewertung',
        min: 0,
        max: 5,
        step: 0.5,
        text: ({ lower, upper }: { lower: number; upper: number }) =>
          `${lower}–${upper}`,
      },
    });
    await settle();
    const slider = element().querySelector<HTMLIonRangeElement>('ion-range');
    expect(slider.dualKnobs).toBeTrue();
    expect(slider.min).toBe(0);
    expect(slider.max).toBe(5);
    expect(slider.step).toBe(0.5);
    // In a row of the cards as the properties above, so it lines up with them.
    expect(slider.closest('ion-list.bq-rows ion-item')).not.toBeNull();
    expect(element().querySelector('.range-head').textContent).toContain(
      'Bewertung0–5',
    );
    expect(reset()).toBeNull();

    // Its words follow the knob, the filter waits until it is let go.
    slider.dispatchEvent(
      new CustomEvent('ionInput', {
        detail: { value: { lower: 1.5, upper: 5 } },
      }),
    );
    await settle();
    expect(element().querySelector('.range-head').textContent).toContain(
      '1.5–5',
    );
    expect(reset()).toBeNull();
    expect(slider.pin).toBeFalsy();

    slider.dispatchEvent(
      new CustomEvent('ionChange', {
        detail: { value: { lower: 2.5, upper: 5 } },
      }),
    );
    // A one-knob value is no range and changes nothing.
    slider.dispatchEvent(
      new CustomEvent('ionChange', { detail: { value: 3 } }),
    );
    await settle();
    expect(element().querySelector('.range-head').textContent).toContain(
      '2.5–5',
    );
    expect(reset()).not.toBeNull();
    element().querySelector<HTMLElement>('.foot .bq-primary').click();
    await settle();
    expect(dismissed[0].data).toEqual(
      jasmine.objectContaining({ range: { lower: 2.5, upper: 5 } }),
    );

    reset().click();
    await settle();
    expect(element().querySelector('.range-head').textContent).toContain('0–5');
  });

  it('has its radios in no list, which could not hold them', async () => {
    const cards = [
      ...element().querySelectorAll<
        HTMLElement & { componentOnReady?(): Promise<unknown> }
      >('ion-list:has(ion-radio-group)'),
    ];
    await Promise.all(cards.map((card) => card.componentOnReady?.()));
    await settle();

    expect(cards.map((card) => card.getAttribute('role'))).toEqual(['none']);
  });

  it('opens as a sheet on a phone and as a dialog on a tablet', async () => {
    const modal = {
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ data: START, role: 'apply' }),
    };
    const controller = jasmine.createSpyObj<ModalController>(
      'ModalController',
      { create: Promise.resolve(modal as unknown as HTMLIonModalElement) },
    );

    expect(
      await FilterSheetComponent.open(controller, false, MODEL, START),
    ).toEqual(START);
    expect(controller.create.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({
        breakpoints: [0, 1],
        handle: false,
        cssClass: ['bq-sheet', 'bq-sheet--tall'],
      }),
    );
    // Without filters as high as its content.
    await FilterSheetComponent.open(
      controller,
      false,
      { ...MODEL, groups: [] },
      START,
    );
    expect(controller.create.calls.mostRecent().args[0].cssClass).toBe(
      'bq-sheet',
    );

    modal.onWillDismiss = () =>
      Promise.resolve({ data: undefined, role: 'backdrop' });
    expect(
      await FilterSheetComponent.open(controller, true, MODEL, START),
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

    expect(element().querySelector('app-segment')).toBeNull();
    const arrange = element().querySelector<HTMLElement>('.arrange');
    expect(arrange.textContent.trim()).toBe('Sortierung festlegen');
    arrange.click();
    await settle();
    expect(dismissed).toEqual([
      {
        data: {
          sort: 'own',
          reversed: false,
          only: [],
          picked: [],
          facets: {},
          arrange: true,
        },
        role: 'apply',
      },
    ]);
  });
  describe('with a property of many values', () => {
    /** 120 roasters as a large stock has them, with how many beans each. */
    const ROASTERS = [
      { value: 'r:Rösterei Ölmühle', label: 'Rösterei Ölmühle', count: 3 },
      { value: 'r:The Barn', label: 'The Barn', count: 9 },
      { value: 'r:Bonanza', label: 'Bonanza', count: 3 },
      ...Array.from({ length: 117 }, (_, at) => ({
        value: `r:Roaster ${at + 100}`,
        label: `Roaster ${at + 100}`,
        count: 1,
      })),
    ];

    function row(): HTMLElement {
      return element().querySelector<HTMLElement>('ion-item.facet');
    }

    function shownBoxes(): string[] {
      return [
        ...element().querySelectorAll<HTMLElement>('ion-checkbox .label'),
      ].map((label) => label.textContent.trim());
    }

    async function search(query: string): Promise<void> {
      element()
        .querySelector('ion-searchbar')
        .dispatchEvent(
          new CustomEvent('ionInput', { detail: { value: query } }),
        );
      await settle();
    }

    beforeEach(async () => {
      fixture.componentRef.setInput('model', {
        ...MODEL,
        groups: [...MODEL.groups, { title: 'Röster', options: ROASTERS }],
      });
      await settle();
    });

    it('shows them as one row with a page of its own, not as chips; few values stay chips', () => {
      expect(chip('Espresso')).toBeDefined();
      expect(chip('The Barn')).toBeUndefined();
      expect(row().querySelector('.visually-hidden').textContent).toBe(
        'Röster, alle 120',
      );
      expect(row().querySelector('ion-icon').getAttribute('name')).toBe(
        'chevron-forward-outline',
      );
    });

    it('lists the values on their page as boxes, most beans first, and picks them', async () => {
      row().click();
      await settle();

      expect(element().querySelector('h1').textContent.trim()).toBe('Röster');
      expect(element().querySelector('app-sheet-head .back').ariaLabel).toBe(
        'Zurück zu Sortieren und filtern',
      );
      expect(element().querySelector('fieldset.states')).toBeNull();
      expect(shownBoxes().slice(0, 4)).toEqual([
        'The Barn',
        'Bonanza',
        'Rösterei Ölmühle',
        'Roaster 100',
      ]);
      expect(shownBoxes().length).toBe(120);
      expect(
        box('The Barn').querySelector('.visually-hidden').textContent,
      ).toBe('The Barn, 9');

      tick('Bonanza', true);
      await settle();
      expect(box('Bonanza').checked).toBeTrue();
      // Ticked values do not jump to the top while the page is open.
      expect(shownBoxes()[1]).toBe('Bonanza');

      element().querySelector<HTMLElement>('.foot .bq-primary').click();
      await settle();
      expect(dismissed[0].data).toEqual(
        jasmine.objectContaining({ picked: ['r:Bonanza'] }),
      );
    });

    it('lists the properties with a sheet of their own under the same heading and hides them on the page', async () => {
      fixture.componentRef.setInput('model', {
        ...MODEL,
        groups: [...MODEL.groups, { title: 'Röster', options: ROASTERS }],
        facets: [
          {
            key: 'bean',
            title: 'Bohnensorte',
            options: [{ value: 'b1', label: 'Kiambu AA' }],
          },
        ],
      });
      await settle();
      const titles = () =>
        [...element().querySelectorAll('.facet-title')].map((title) =>
          title.textContent.trim(),
        );
      // The heading names the section for screen readers only.
      expect(element().querySelectorAll('section h2').length).toBe(1);
      expect(element().querySelector('section h2').className).toBe(
        'visually-hidden',
      );
      expect(titles()).toEqual(['Röster', 'Bohnensorte']);

      row().click();
      await settle();
      expect(titles()).toEqual([]);
    });

    it('finds values by a part of their name and says when none matches', async () => {
      row().click();
      await settle();

      await search('ÖLM');
      expect(shownBoxes()).toEqual(['Rösterei Ölmühle']);
      expect(element().querySelector('.none').textContent.trim()).toBe('');

      await search('xyz');
      expect(shownBoxes()).toEqual([]);
      expect(element().querySelector('.none').textContent.trim()).toBe(
        'Kein Wert passt zu „xyz“.',
      );
    });

    it('goes back with the picks named in the row, the picked first on the page, and clears them with "Clear selection"', async () => {
      row().click();
      await settle();
      tick('Roaster 150', true);
      tick('The Barn', true);
      await settle();

      element().querySelector<HTMLElement>('app-sheet-head .back').click();
      await settle();
      expect(element().querySelector('h1').textContent.trim()).toBe(
        'Sortieren und filtern',
      );
      expect(row().querySelector('.visually-hidden').textContent).toBe(
        'Röster, The Barn, Roaster 150',
      );

      row().click();
      await settle();
      expect(shownBoxes().slice(0, 3)).toEqual([
        'The Barn',
        'Roaster 150',
        'Bonanza',
      ]);
      expect(reset().textContent.trim()).toBe('Auswahl aufheben');

      reset().click();
      await settle();
      expect(box('The Barn').checked).toBeFalse();
      expect(reset()).toBeNull();
    });

    it('counts the values in the states ticked, as the result does', async () => {
      fixture.componentRef.setInput('model', {
        ...MODEL,
        groups: [...MODEL.groups, { title: 'Röster', options: ROASTERS }],
        counts: (state: FilterState) =>
          new Map([
            ['r:The Barn', state.only.includes('archive') ? 4 : 2],
            ['r:Bonanza', 1],
          ]),
      });
      await settle();
      tick('Archiv', true);
      await settle();
      row().click();
      await settle();

      expect(shownBoxes().slice(0, 2)).toEqual(['The Barn', 'Bonanza']);
      expect(
        box('The Barn').querySelector('.visually-hidden').textContent,
      ).toBe('The Barn, 4');
      expect(box('Rösterei Ölmühle').querySelector('.count').textContent).toBe(
        '0',
      );
    });
  });

  it('says below the result what its note adds, and with it in the status', async () => {
    fixture.componentRef.setInput('model', {
      ...MODEL,
      note: (state: FilterState) =>
        state.picked.length > 0 ? '2 passende Bohnen liegen im Archiv.' : '',
    });
    await settle();
    expect(element().querySelector('.foot .note')).toBeNull();

    chip('Espresso').click();
    await settle();

    expect(element().querySelector('.foot .note').textContent.trim()).toBe(
      '2 passende Bohnen liegen im Archiv.',
    );
    expect(element().querySelector('.foot [role=status]').textContent).toBe(
      '8 Zubereitungen. 2 passende Bohnen liegen im Archiv.',
    );
  });

  describe('with states to show', () => {
    const SHOWN: FilterSheetModel = {
      ...MODEL,
      only: [{ value: 'favourite', label: 'Nur Favoriten', count: 2 }],
      show: {
        options: [
          { value: 'open', label: 'Vorrätig', count: 5 },
          { value: 'frozen', label: 'Gefroren', count: 3 },
        ],
        start: ['open'],
      },
    };

    function group(): HTMLFieldSetElement {
      return element().querySelector('fieldset.show');
    }

    function keep(): HTMLElement | null {
      return group().querySelector<HTMLElement>('.keep');
    }

    beforeEach(async () => {
      fixture.componentRef.setInput('model', SHOWN);
      fixture.componentRef.setInput('state', { ...START, show: ['open'] });
      await settle();
    });

    it('offers them under "Show", apart from the filter of favourites', () => {
      expect(group().querySelector('legend').textContent.trim()).toBe('Zeigen');
      expect(box('Vorrätig').closest('fieldset')).toBe(group());
      expect(box('Nur Favoriten').closest('fieldset')).not.toBe(group());
      expect(box('Gefroren').checked).toBeFalse();
    });

    it('puts what it shows and the filter above the sort, on the first screen', () => {
      expect(
        [...element().querySelectorAll('ion-content > * > .legend')].map(
          (legend) => legend.textContent.trim(),
        ),
      ).toEqual(['Zeigen', 'Filter', 'Sortieren', 'Reihenfolge']);
    });

    it('keeps the last state ticked, disabled, drawn ticked and said why', async () => {
      expect(box('Vorrätig').checked).toBeTrue();
      expect(box('Vorrätig').disabled).toBeTrue();
      // Drawn over the box Ionic fades, so it does not read as unavailable.
      const modal = element().parentNode;
      document.body.append(element());
      await settle();
      const drawn = (label: string) =>
        getComputedStyle(box(label), '::before').content;
      expect(drawn('Vorrätig')).toBe('""');
      expect(drawn('Gefroren')).toBe('none');
      modal.append(element());
      expect(
        box('Vorrätig').querySelector('.visually-hidden').textContent,
      ).toBe('Vorrätig, 5. Mindestens einer bleibt angehakt.');
      expect(keep().textContent.trim()).toBe(
        'Mindestens einer bleibt angehakt.',
      );
      expect(keep().ariaHidden).toBe('true');

      tick('Gefroren', true);
      await settle();
      expect(box('Vorrätig').disabled).toBeFalse();
      expect(keep()).toBeNull();

      tick('Vorrätig', false);
      await settle();
      expect(box('Gefroren').disabled).toBeTrue();
      // A tap that still got through leaves one state.
      tick('Gefroren', false);
      await settle();
      expect(box('Gefroren').checked).toBeTrue();
    });

    it('counts the states to keep to within the states shown', async () => {
      fixture.componentRef.setInput('model', {
        ...SHOWN,
        counts: (state: FilterState) =>
          new Map([['favourite', state.show?.includes('frozen') ? 7 : 2]]),
      });
      await settle();
      expect(box('Nur Favoriten').querySelector('.count').textContent).toBe(
        '2',
      );

      tick('Gefroren', true);
      await settle();
      expect(
        box('Nur Favoriten').querySelector('.visually-hidden').textContent,
      ).toBe('Nur Favoriten, 7');
    });

    it('resets to the start, and closes with the states shown', async () => {
      expect(reset()).toBeNull();
      tick('Gefroren', true);
      tick('Vorrätig', false);
      await settle();
      expect(reset()).not.toBeNull();

      element().querySelector<HTMLElement>('.foot .bq-primary').click();
      await settle();
      expect(dismissed[0].data).toEqual(
        jasmine.objectContaining({ show: ['frozen'], only: [] }),
      );

      reset().click();
      await settle();
      expect(box('Vorrätig').checked).toBeTrue();
      expect(box('Gefroren').checked).toBeFalse();
      expect(reset()).toBeNull();
    });
  });
});
