import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { IBean } from '../../../../interfaces/bean/iBean';
import { IBrewBeanPart } from '../../../../interfaces/brew/iBrewBeanPart';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { BeanStore } from '../../../../stores/beans/bean.store';
import {
  NO_SCALE_TAKES,
  scaleTake,
} from '../../../../stores/brews/brew-bean-scale-rules';
import { DeepReadonly } from '../../../../stores/core/read-only';
import {
  BeanPartScaleRequest,
  BrewBeanPartsComponent,
} from '../brew-bean-parts.component';

function bean(uuid: string, finished = false): DeepReadonly<IBean> {
  return {
    name: `Bean ${uuid}`,
    finished,
    config: { uuid },
  } as unknown as DeepReadonly<IBean>;
}

describe('BrewBeanPartsComponent', () => {
  let fixture: ComponentFixture<BrewBeanPartsComponent>;
  let emitted: IBrewBeanPart[][];
  let requested: BeanPartScaleRequest[];
  let removed: number[];
  let ratios: number;
  let chosen: string | undefined;
  let modalProps: Record<string, unknown> | undefined;
  const entries = signal<DeepReadonly<IBean>[]>([]);

  function create(
    parts: IBrewBeanPart[],
    inputs: Record<string, unknown> = {},
  ): HTMLElement {
    fixture = TestBed.createComponent(BrewBeanPartsComponent);
    fixture.componentRef.setInput('parts', parts);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    emitted = [];
    requested = [];
    removed = [];
    ratios = 0;
    fixture.componentInstance.partsChange.subscribe((_p) => {
      emitted.push(_p);
      // As the form does: the parts it is given are the ones emitted.
      fixture.componentRef.setInput('parts', _p);
    });
    fixture.componentInstance.scaleWeightRequested.subscribe((_r) =>
      requested.push(_r),
    );
    fixture.componentInstance.partRemoved.subscribe((_i) =>
      removed.push(_i + emitted.length * 10),
    );
    fixture.componentInstance.ratioCalculatorRequested.subscribe(
      () => ratios++,
    );
    // Attached, so that the focus can move and the tabs are laid out.
    document.body.appendChild(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function tabs(): HTMLElement[] {
    return Array.from(element().querySelectorAll<HTMLElement>('[role="tab"]'));
  }

  function panel(): HTMLElement {
    return element().querySelector<HTMLElement>('[role="tabpanel"]');
  }

  function render() {
    fixture.detectChanges();
  }

  function press(key: string) {
    element()
      .querySelector('[role="tab"][aria-selected="true"]')
      .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    render();
  }

  function hint(): string {
    return Array.from(panel().querySelectorAll('[role="status"]'))
      .map((_status) => _status.textContent.trim())
      .join('|');
  }

  const AB: IBrewBeanPart[] = [
    { bean: 'A', grind_weight: 9 },
    { bean: 'B', grind_weight: 0 },
  ];

  /**
   * The element focused last. Ionic shows its items once they are hydrated,
   * which a test does not wait for, so `activeElement` would not move.
   */
  let focus: jasmine.Spy;
  const focused = () => focus.calls.mostRecent()?.object as HTMLElement;

  beforeEach(() => {
    entries.set([bean('A'), bean('B'), bean('C'), bean('D', true)]);
    focus = spyOn(HTMLElement.prototype, 'focus').and.callThrough();
    chosen = undefined;
    modalProps = undefined;
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        {
          provide: BeanStore,
          useValue: {
            entries,
            byUuid: computed(
              () => new Map(entries().map((_b) => [_b.config.uuid, _b])),
            ),
          },
        },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => ({ date_format: 'DD.MM.YYYY' }) },
        },
        {
          provide: ModalController,
          useValue: {
            create: (_options: { componentProps: Record<string, unknown> }) => {
              modalProps = _options.componentProps;
              return Promise.resolve({
                present: () => Promise.resolve(),
                onDidDismiss: () =>
                  Promise.resolve({
                    data:
                      chosen === undefined
                        ? undefined
                        : { selected_values: [chosen] },
                  }),
              });
            },
          },
        },
      ],
    });
  });

  afterEach(() =>
    (fixture?.nativeElement as HTMLElement | undefined)?.remove(),
  );

  it('shows the beans as tabs in their order, the first one chosen', () => {
    const host = create(AB);

    expect(
      host.querySelector('[role="tablist"]').getAttribute('aria-label'),
    ).toBe('A11Y.BREW_BEAN_PARTS');
    expect(
      tabs().map((_tab) =>
        Array.from(_tab.children).map((_line) => _line.textContent),
      ),
    ).toEqual([
      ['Bean A', '9 g'],
      ['Bean B', '– g'],
    ]);
    expect(tabs().map((_tab) => _tab.getAttribute('aria-selected'))).toEqual([
      'true',
      'false',
    ]);
    expect(tabs().map((_tab) => _tab.tabIndex)).toEqual([0, -1]);
    expect(tabs()[0].getAttribute('aria-controls')).toBe(panel().id);
    expect(panel().getAttribute('aria-labelledby')).toBe(tabs()[0].id);
    expect(panel().textContent).toContain('Bean A');
    expect(host.querySelector('[aria-live]')).toBeNull();
  });

  it('names a tab with its dose for a screen reader, and only by the bean without one', () => {
    create(AB);

    expect(tabs().map((_tab) => _tab.getAttribute('aria-label'))).toEqual([
      'A11Y.BREW_BEAN_PART_TAB',
      'Bean B',
    ]);
  });

  it('names an empty place by its position', () => {
    create([
      { bean: 'A', grind_weight: 9 },
      { bean: '', grind_weight: 9 },
    ]);
    tabs()[1].click();
    render();

    expect(tabs()[1].textContent).toContain('BREW_BEAN_PART_NUMBER');
    expect(panel().textContent).toContain('BREW_BEAN_PART_CHOOSE');
  });

  it('tells beans of the same name apart on the tab', () => {
    entries.set([
      {
        name: 'Ethiopia',
        roastingDate: '2026-11-01',
        config: { uuid: 'S1' },
      } as unknown as DeepReadonly<IBean>,
      {
        name: 'Ethiopia',
        roastingDate: '2026-11-15',
        config: { uuid: 'S2' },
      } as unknown as DeepReadonly<IBean>,
    ]);
    create([
      { bean: 'S1', grind_weight: 9 },
      { bean: 'S2', grind_weight: 0 },
    ]);

    expect(
      tabs().map((_tab) =>
        Array.from(_tab.children).map((_line) => _line.textContent),
      ),
    ).toEqual([
      ['Ethiopia', '01.11.2026', '9 g'],
      ['Ethiopia', '15.11.2026', '– g'],
    ]);
    expect(panel().textContent).toContain('Ethiopia (01.11.2026)');
  });

  it('leaves a field of the panel before showing another tab, so its value is given', () => {
    create(AB);
    const field = document.createElement('input');
    panel().appendChild(field);
    field.focus();
    const left = jasmine.createSpy('blur');
    field.addEventListener('blur', left);

    tabs()[1].click();

    expect(left).toHaveBeenCalled();
  });

  it('keeps the focus on a tab chosen with the keyboard', () => {
    create(AB);
    tabs()[0].focus();
    const left = jasmine.createSpy('blur');
    tabs()[0].addEventListener('blur', left);

    tabs()[1].click();

    expect(left).not.toHaveBeenCalled();
  });

  it('shows the bean of the tab clicked', () => {
    create(AB);

    tabs()[1].click();
    render();

    expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
    expect(panel().getAttribute('aria-labelledby')).toBe(tabs()[1].id);
    expect(panel().textContent).toContain('Bean B');
  });

  it('moves through the tabs with the arrows, Home and End', () => {
    create([...AB, { bean: 'C', grind_weight: 1 }]);
    const active = () =>
      tabs().findIndex((_tab) => _tab.getAttribute('aria-selected') === 'true');

    press('ArrowRight');
    expect(active()).toBe(1);
    expect(focused()).toBe(tabs()[1]);
    press('End');
    expect(active()).toBe(2);
    press('ArrowRight');
    expect(active()).toBe(0);
    press('ArrowLeft');
    expect(active()).toBe(2);
    press('Home');
    expect(active()).toBe(0);
    expect(focused()).toBe(tabs()[0]);
    press('a');
    expect(active()).toBe(0);
  });

  it('gives a new list with the weight typed', () => {
    create(AB);
    const component = fixture.componentInstance as unknown as {
      setWeight: (_i: number, _k: string, _v: unknown) => void;
    };

    component.setWeight(1, 'grind_weight', '7,5');
    component.setWeight(1, 'grind_weight', '7.5');

    expect(emitted).toEqual([
      [
        { bean: 'A', grind_weight: 9 },
        { bean: 'B', grind_weight: 7.5 },
      ],
    ]);
  });

  it('shows the bean weights only when shown or entered', () => {
    expect(create(AB).querySelectorAll('ion-input').length).toBe(1);
    expect(
      create(AB, { beanWeightInShown: true }).querySelectorAll('ion-input')
        .length,
    ).toBe(2);
    expect(
      create([
        { bean: 'A', grind_weight: 9, bean_weight_in: 9 },
        { bean: 'B', grind_weight: 9, bean_weight_in: 0 },
      ]).querySelectorAll('ion-input').length,
    ).toBe(2);
  });

  describe('with a scale', () => {
    it('asks the form for the weight of the bean and field shown', () => {
      create(AB, { scaleConnected: true, beanWeightInShown: true });
      tabs()[1].click();
      render();

      for (const label of [
        'A11Y.SET_GRIND_DOSE_OF_BEAN_FROM_SCALE',
        'A11Y.SET_BEAN_WEIGHT_IN_OF_BEAN_FROM_SCALE',
      ]) {
        panel().querySelector<HTMLElement>(`[aria-label="${label}"]`).click();
      }

      expect(requested).toEqual([
        { index: 1, key: 'grind_weight', name: 'Bean B' },
        { index: 1, key: 'bean_weight_in', name: 'Bean B' },
      ]);
    });

    it('explains a take at its bean in a status, until the weight is changed', () => {
      const take = scaleTake(scaleTake(NO_SCALE_TAKES, 0, 9).takes, 1, 18);
      create(
        [
          { bean: 'A', grind_weight: 9 },
          { bean: 'B', grind_weight: 9 },
        ],
        {
          scaleConnected: true,
          scaleHint: { part: 1, key: 'grind_weight', grams: 9, take },
        },
      );
      expect(panel().querySelectorAll('[role="status"]').length).toBe(1);
      expect(hint()).toBe('');

      tabs()[1].click();
      render();
      expect(hint()).toBe('BREW_BEAN_PART_SCALE_MINUS');

      (
        fixture.componentInstance as unknown as {
          setWeight: (_i: number, _k: string, _v: unknown) => void;
        }
      ).setWeight(1, 'grind_weight', '11');
      render();
      expect(hint()).toBe('');
    });

    it('says nothing for a take without a note', () => {
      create(AB, {
        scaleHint: {
          part: 0,
          key: 'grind_weight',
          grams: 9,
          take: scaleTake(NO_SCALE_TAKES, 0, 9),
        },
      });

      expect(hint()).toBe('');
    });
  });

  it('removes the bean shown and chooses and focuses the tab before it', () => {
    create([...AB, { bean: 'C', grind_weight: 2 }]);
    tabs()[2].click();
    render();

    const remove = panel().querySelector<HTMLElement>('.bean-part-remove');
    expect(remove.getAttribute('aria-label')).toBe(
      'A11Y.BREW_BEAN_PART_REMOVE',
    );
    expect(remove.textContent.trim()).toBe('BREW_BEAN_PART_REMOVE');
    remove.click();
    render();

    expect(emitted[0]).toEqual(AB);
    // Told before the parts without it.
    expect(removed).toEqual([2]);
    expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
    expect(focused()).toBe(tabs()[1]);
  });

  it('gives the parts of one bean when the second last is removed', () => {
    create(AB);

    panel().querySelector<HTMLElement>('.bean-part-remove').click();

    expect(emitted).toEqual([[{ bean: 'B', grind_weight: 0 }]]);
  });

  it('adds another open bean, offered without the beans used, and chooses and focuses it', async () => {
    create(AB);
    chosen = 'C';

    element()
      .querySelector<HTMLElement>('[aria-label="A11Y.BREW_USE_ANOTHER_BEAN"]')
      .click();
    await fixture.whenStable();
    render();

    expect(modalProps).toEqual(
      jasmine.objectContaining({ multiple: false, excluded: ['A', 'B'] }),
    );
    expect(emitted).toEqual([[...AB, { bean: 'C', grind_weight: 0 }]]);
    expect(tabs()[2].getAttribute('aria-selected')).toBe('true');
    expect(focused()).toBe(tabs()[2]);
  });

  it('keeps the parts when no bean is added', async () => {
    create(AB);

    element()
      .querySelector<HTMLElement>('[aria-label="A11Y.BREW_USE_ANOTHER_BEAN"]')
      .click();
    await fixture.whenStable();

    expect(emitted).toEqual([]);
  });

  it('offers no other bean when every open bean is used', () => {
    entries.set([bean('A'), bean('B'), bean('D', true)]);

    expect(
      create(AB).querySelector('[aria-label="A11Y.BREW_USE_ANOTHER_BEAN"]'),
    ).toBeNull();
  });

  it('changes the bean of the tab shown, without offering the other beans', async () => {
    create(AB);
    tabs()[1].click();
    render();
    chosen = 'C';

    panel().querySelector<HTMLElement>('.bean-part-choice').click();
    await fixture.whenStable();

    expect(modalProps).toEqual(
      jasmine.objectContaining({ selectedValues: ['B'], excluded: ['A'] }),
    );
    expect(emitted).toEqual([
      [
        { bean: 'A', grind_weight: 9 },
        { bean: 'C', grind_weight: 0 },
      ],
    ]);
  });

  it('keeps the parts when the chooser is closed without a bean', async () => {
    create(AB);

    panel().querySelector<HTMLElement>('.bean-part-choice').click();
    await fixture.whenStable();

    expect(emitted).toEqual([]);
  });

  it('chooses and focuses the part asked for once shown', async () => {
    create(AB, { focusPart: 1 });
    await fixture.whenStable();

    expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
    expect(focused()).toBe(tabs()[1]);
  });

  it('scrolls the tab chosen into the tab list and fades the edge with more tabs', () => {
    create(
      ['A', 'B', 'C', 'E', 'F'].map((_bean) => ({
        bean: _bean,
        grind_weight: 1,
      })),
    );
    element().style.width = '320px';
    const list = element().querySelector<HTMLElement>('[role="tablist"]');
    list.dispatchEvent(new Event('scroll'));
    render();
    expect(list.classList).toContain('more-after');
    expect(list.classList).not.toContain('more-before');

    press('End');

    expect(list.scrollLeft).toBeGreaterThan(0);
    expect(list.classList).toContain('more-before');
    expect(list.classList).not.toContain('more-after');
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
      window.innerWidth,
    );
  });

  describe('totals', () => {
    it('shows the ground coffee total with the ratio calculator', () => {
      const host = create([
        { bean: 'A', grind_weight: 9 },
        { bean: 'B', grind_weight: 8.5 },
      ]);

      const total = host.querySelector('.bean-parts-total');
      expect(total.textContent).toContain('BREW_DATA_GRIND_WEIGHT_TOTAL');
      expect(total.textContent).toContain('17.5');
      expect(total.textContent).not.toContain('BREW_DATA_BEAN_WEIGHT_IN_TOTAL');
      total
        .querySelector<HTMLElement>('[aria-label="A11Y.BREW_RATIO_CALCULATOR"]')
        .click();
      expect(ratios).toBe(1);
    });

    it('shows the bean weight total when the bean weight is shown', () => {
      const total = create(
        [
          { bean: 'A', grind_weight: 9, bean_weight_in: 10 },
          { bean: 'B', grind_weight: 8, bean_weight_in: 9 },
        ],
        { beanWeightInShown: true, grindWeightShown: false },
      ).querySelector('.bean-parts-total');

      expect(total.textContent).toContain('BREW_DATA_BEAN_WEIGHT_IN_TOTAL');
      expect(total.textContent).toContain('19');
      expect(total.textContent).not.toContain('BREW_DATA_GRIND_WEIGHT_TOTAL');
      expect(
        total.querySelector('[aria-label="A11Y.BREW_RATIO_CALCULATOR"]'),
      ).toBeNull();
    });

    it('shows no totals when neither weight is shown', () => {
      expect(
        create(AB, { grindWeightShown: false }).querySelector(
          '.bean-parts-total',
        ),
      ).toBeNull();
    });
  });

  it('names the beans of a brew unlike the blend of a roaster and adding a bean', () => {
    for (const texts of [en, de]) {
      const taken = [
        texts.BEAN_DATA_MIX,
        texts.BEAN_MIX_BLEND,
        texts.ADD_BEAN,
      ].map((_text) => _text.toLowerCase());
      const ours = [
        texts.BREW_BEAN_PART_CHOOSE,
        texts.BREW_BEAN_PART_REMOVE,
        texts.A11Y.BREW_USE_ANOTHER_BEAN,
        texts.A11Y.BREW_BEAN_PARTS,
      ];
      for (const text of ours) {
        expect(text).toBeTruthy();
        for (const word of taken) {
          expect(text.toLowerCase()).not.toContain(word);
        }
      }
    }
  });
});
