import { computed, EventEmitter, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { IBean } from '../../../../interfaces/bean/iBean';
import { IBrewBeanPart } from '../../../../interfaces/brew/iBrewBeanPart';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import {
  BeanPartScaleTake,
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
  let said: BeanPartScaleTake[];
  let ratios: number;
  let chosen: string | undefined;
  let modalProps: Record<string, unknown> | undefined;
  let reading: number;
  let weightChange: EventEmitter<{ actual: number }>;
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
    said = [];
    ratios = 0;
    fixture.componentInstance.partsChange.subscribe((_p) => {
      emitted.push(_p);
      // As the form does: the parts it is given are the ones emitted.
      fixture.componentRef.setInput('parts', _p);
    });
    fixture.componentInstance.scaleWeightTaken.subscribe((_t) => said.push(_t));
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

  function takeFromScale(shows: number) {
    reading = shows;
    panel()
      .querySelector<HTMLElement>(
        '[aria-label="A11Y.SET_GRIND_DOSE_OF_BEAN_FROM_SCALE"]',
      )
      .click();
    render();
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
    reading = 0;
    weightChange = new EventEmitter();
    const scale = { weightChange };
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
          provide: CoffeeBluetoothDevicesService,
          useValue: {
            getScale: () => scale,
            getScaleWeight: () => reading,
          },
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
    it('takes off what the bean before left on the scale and says so', () => {
      create(AB, { scaleConnected: true });

      takeFromScale(9);
      expect(panel().textContent).not.toContain('BREW_BEAN_PART_SCALE_MINUS');
      tabs()[1].click();
      render();
      takeFromScale(18);

      expect(emitted.at(-1)).toEqual([
        { bean: 'A', grind_weight: 9 },
        { bean: 'B', grind_weight: 9 },
      ]);
      expect(said).toEqual([
        { name: 'Bean A', grams: 9 },
        { name: 'Bean B', grams: 9 },
      ]);
      expect(panel().textContent).toContain('BREW_BEAN_PART_SCALE_MINUS');
      tabs()[0].click();
      render();
      expect(panel().textContent).not.toContain('BREW_BEAN_PART_SCALE_MINUS');
    });

    it('counts from 0 once the scale showed less in between', () => {
      create(AB, { scaleConnected: true });

      takeFromScale(9);
      weightChange.emit({ actual: 0 });
      tabs()[1].click();
      render();
      takeFromScale(12);

      expect(emitted.at(-1)[1].grind_weight).toBe(12);
      expect(panel().textContent).not.toContain('BREW_BEAN_PART_SCALE_MINUS');
    });

    it('counts from 0 once the app tared the scale', () => {
      create(AB, { scaleConnected: true });

      takeFromScale(9);
      fixture.componentInstance.scaleTared();
      tabs()[1].click();
      render();
      takeFromScale(18);

      expect(emitted.at(-1)[1].grind_weight).toBe(18);
    });

    it('takes the bean weight on its own', () => {
      create(AB, { scaleConnected: true, beanWeightInShown: true });
      takeFromScale(9);
      reading = 20;

      panel()
        .querySelector<HTMLElement>(
          '[aria-label="A11Y.SET_BEAN_WEIGHT_IN_OF_BEAN_FROM_SCALE"]',
        )
        .click();
      render();

      expect(emitted.at(-1)[0]).toEqual({
        bean: 'A',
        grind_weight: 9,
        bean_weight_in: 20,
      });
    });

    it('forgets what it took off once a bean is removed', () => {
      create([...AB, { bean: 'C', grind_weight: 0 }], {
        scaleConnected: true,
      });
      tabs()[2].click();
      render();
      takeFromScale(9);

      panel().querySelector<HTMLElement>('.bean-part-remove').click();
      render();
      takeFromScale(18);

      expect(emitted.at(-1)).toEqual([
        { bean: 'A', grind_weight: 9 },
        { bean: 'B', grind_weight: 9 },
      ]);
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
