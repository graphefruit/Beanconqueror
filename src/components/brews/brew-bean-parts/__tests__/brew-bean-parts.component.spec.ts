import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { IBean } from '../../../../interfaces/bean/iBean';
import { IBrewBeanPart } from '../../../../interfaces/brew/iBrewBeanPart';
import { BeanStore } from '../../../../stores/beans/bean.store';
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
  let scale: BeanPartScaleRequest[];
  let tared: number;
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
    scale = [];
    tared = 0;
    fixture.componentInstance.partsChange.subscribe((_p) => emitted.push(_p));
    fixture.componentInstance.scaleWeightRequested.subscribe((_r) =>
      scale.push(_r),
    );
    fixture.componentInstance.tareRequested.subscribe(() => tared++);
    // Attached, so that the focus can move.
    document.body.appendChild(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const AB: IBrewBeanPart[] = [
    { bean: 'A', grind_weight: 9 },
    { bean: 'B', grind_weight: 9 },
  ];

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

  /**
   * The element focused last. Ionic shows its items once they are hydrated,
   * which a test does not wait for, so `activeElement` would not move.
   */
  let focus: jasmine.Spy;
  const focused = () => focus.calls.mostRecent()?.object as HTMLElement;

  afterEach(() =>
    (fixture?.nativeElement as HTMLElement | undefined)?.remove(),
  );

  it('shows each bean as a group named by its heading, in their order', () => {
    const element = create(AB);

    const groups = Array.from(
      element.querySelectorAll<HTMLElement>('[role="group"]'),
    );
    expect(groups.length).toBe(2);
    expect(
      groups.map(
        (_group) =>
          element.querySelector(`#${_group.getAttribute('aria-labelledby')}`)
            .textContent,
      ),
    ).toEqual(['Bean A', 'Bean B']);
    expect(element.querySelector('[aria-live]')).toBeNull();
    expect(element.textContent).toContain('BREW_BEAN_PARTS_HINT');
  });

  it('names an empty place by its position', () => {
    const element = create([
      { bean: 'A', grind_weight: 9 },
      { bean: '', grind_weight: 9 },
    ]);

    expect(element.querySelector('#brew-bean-part-1').textContent).toBe(
      'BREW_BEAN_PART_NUMBER',
    );
    expect(element.textContent).toContain('BREW_BEAN_PART_CHOOSE');
  });

  it('gives a new list with the weight typed', () => {
    create(AB);
    const component = fixture.componentInstance as unknown as {
      setWeight: (_i: number, _k: string, _v: unknown) => void;
    };

    component.setWeight(1, 'grind_weight', '7,5');
    component.setWeight(1, 'grind_weight', '9');

    expect(emitted).toEqual([
      [
        { bean: 'A', grind_weight: 9 },
        { bean: 'B', grind_weight: 7.5 },
      ],
    ]);
  });

  it('shows the bean weights only when shown or entered', () => {
    expect(create(AB).querySelectorAll('ion-input').length).toBe(2);
    expect(
      create(AB, { beanWeightInShown: true }).querySelectorAll('ion-input')
        .length,
    ).toBe(4);
    expect(
      create([
        { bean: 'A', grind_weight: 9, bean_weight_in: 9 },
        { bean: 'B', grind_weight: 9, bean_weight_in: 0 },
      ]).querySelectorAll('ion-input').length,
    ).toBe(4);
  });

  it('asks the scale for a part and then shows the tare hint before the next bean', () => {
    const element = create(AB, { scaleConnected: true });
    const scaleButton = element.querySelectorAll<HTMLElement>(
      '[aria-label="A11Y.SET_GRIND_DOSE_OF_BEAN_FROM_SCALE"]',
    );
    expect(scaleButton.length).toBe(2);
    expect(element.textContent).not.toContain('BREW_BEAN_PART_TARE_HINT');

    scaleButton[0].click();
    fixture.detectChanges();

    expect(scale).toEqual([{ index: 0, key: 'grind_weight', name: 'Bean A' }]);
    const groups = element.querySelectorAll('[role="group"]');
    expect(groups[0].textContent).not.toContain('BREW_BEAN_PART_TARE_HINT');
    expect(groups[1].textContent).toContain('BREW_BEAN_PART_TARE_HINT');

    groups[1].querySelector<HTMLElement>('ion-button').click();
    fixture.detectChanges();

    expect(tared).toBe(1);
    expect(element.textContent).not.toContain('BREW_BEAN_PART_TARE_HINT');
  });

  it('removes a part and focuses the group before it', async () => {
    const element = create([...AB, { bean: 'C', grind_weight: 2 }]);

    element
      .querySelectorAll<HTMLElement>(
        '[aria-label="A11Y.BREW_BEAN_PART_REMOVE"]',
      )[2]
      .click();
    fixture.componentRef.setInput('parts', emitted[0]);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(emitted[0]).toEqual(AB);
    expect(focused()).toBe(element.querySelector('#brew-bean-part-1'));
  });

  it('adds another open bean, offered without the beans used, and focuses it', async () => {
    create(AB);
    chosen = 'C';

    element().querySelector<HTMLElement>('.bean-part-add').click();
    await fixture.whenStable();

    expect(modalProps).toEqual(
      jasmine.objectContaining({ multiple: false, excluded: ['A', 'B'] }),
    );
    expect(emitted).toEqual([[...AB, { bean: 'C', grind_weight: 0 }]]);
    fixture.componentRef.setInput('parts', emitted[0]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(focused()).toBe(element().querySelector('#brew-bean-part-2'));
  });

  it('offers no other bean when every open bean is used', () => {
    entries.set([bean('A'), bean('B'), bean('D', true)]);

    expect(create(AB).textContent).not.toContain('BREW_USE_ANOTHER_BEAN');
  });

  it('changes the bean of a part, without offering the other beans', async () => {
    const element = create(AB);
    chosen = 'C';

    element.querySelectorAll<HTMLElement>('.bean-part-choice')[1].click();
    await fixture.whenStable();

    expect(modalProps).toEqual(
      jasmine.objectContaining({ selectedValues: ['B'], excluded: ['A'] }),
    );
    expect(emitted).toEqual([
      [
        { bean: 'A', grind_weight: 9 },
        { bean: 'C', grind_weight: 9 },
      ],
    ]);
  });

  it('keeps the parts when the chooser is closed without a bean', async () => {
    const element = create(AB);

    element.querySelectorAll<HTMLElement>('.bean-part-choice')[0].click();
    await fixture.whenStable();

    expect(emitted).toEqual([]);
  });

  it('focuses the part asked for once shown', async () => {
    const element = create(AB, { focusPart: 1 });
    await fixture.whenStable();

    expect(focused()).toBe(element.querySelector('#brew-bean-part-1'));
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('names the beans of a brew unlike the blend of a roaster and adding a bean', () => {
    for (const texts of [en, de]) {
      const taken = [
        texts.BEAN_DATA_MIX,
        texts.BEAN_MIX_BLEND,
        texts.ADD_BEAN,
      ].map((_text) => _text.toLowerCase());
      const ours = [
        texts.BREW_USE_ANOTHER_BEAN,
        texts.BREW_BEAN_PARTS_HINT,
        texts.BREW_BEAN_PART_CHOOSE,
        texts.A11Y.BREW_USE_ANOTHER_BEAN,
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
