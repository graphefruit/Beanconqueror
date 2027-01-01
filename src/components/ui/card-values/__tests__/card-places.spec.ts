import { Component, signal, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { CardValue, CardValuesComponent } from '../card-values.component';

/** Cards of one list, each with the same places. */
@Component({
  imports: [CardValuesComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  // The class of the app (app.scss), which tests do not load.
  styles: '.visually-hidden { position: absolute; }',
  template: `<div [style.width.px]="width()">
    @for (card of cards(); track $index) {
      <app-card-values
        [places]="places()"
        [labels]="labels()"
        [values]="card"
      />
    }
  </div>`,
})
class HostComponent {
  public readonly width = signal(326);
  public readonly labels = signal<'below' | 'before' | 'brief'>('below');
  public readonly places = signal<2 | 3 | undefined>(3);
  public readonly cards = signal<readonly (readonly CardValue[])[]>([]);
}

const number = (key: string, value: string): CardValue => ({
  key,
  label: key,
  shown: value,
  figure: value ? { number: value, unit: '' } : undefined,
});

describe('the fixed places of a card', () => {
  const FULL = [
    number('dose', '18'),
    number('time', '27'),
    number('mill', '4'),
  ];
  const GAP = [number('dose', '9'), number('time', ''), number('mill', '24')];

  async function show(): Promise<HTMLElement> {
    refreshTextScale(document);
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.cards.set([FULL, GAP]);
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const lefts = (host: HTMLElement, key: string) =>
    [...host.querySelectorAll(`[data-key=${key}]`)].map(
      (cell) => cell.getBoundingClientRect().left,
    );

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  it('puts a value in the same column of every card, an empty place left free', async () => {
    const host = await show();

    expect(lefts(host, 'time').length).toBe(1);
    for (const key of ['dose', 'mill']) {
      const [first, second] = lefts(host, key);
      expect(second).withContext(key).toBe(first);
    }
    host.remove();
  });

  it('shows the value of 22 over its label of 13, which is read first', async () => {
    const host = await show();
    const cell = host.querySelector('[data-key=dose]');
    const [label, value] = [cell.querySelector('dt'), cell.querySelector('dd')];

    expect(getComputedStyle(value).fontSize).toBe('22px');
    expect(getComputedStyle(label).fontSize).toBe('13px');
    expect(label.nextElementSibling).toBe(value);
    expect(value.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      label.getBoundingClientRect().top + 0.5,
    );
    expect(
      getComputedStyle(host.querySelector('[data-key=mill]'))
        .borderInlineStartWidth,
    ).toBe('1px');
    host.remove();
  });

  it('becomes a list of what there is at large text', async () => {
    document.documentElement.style.fontSize = '200%';
    const host = await show();
    const keys = [
      ...host.querySelectorAll('app-card-values:last-child .bq-card-value'),
    ].map((cell) => cell.getAttribute('data-key'));

    expect(keys).toEqual(['dose', 'mill']);
    expect(new Set(lefts(host, 'dose').concat(lefts(host, 'mill'))).size).toBe(
      1,
    );
    host.remove();
  });

  describe('with the label before its value', () => {
    // The short word stands on the card, the whole one is said: only the short fits in one line.
    const grind = (value: string): CardValue => ({
      ...number('Letzter Mahlgrad', value),
      label: 'Mahlgrad',
      labelSaid: 'Letzter Mahlgrad',
    });
    const MILL = [number('Brühungen', '187'), grind('14,5')];
    const NEW_MILL = [number('Brühungen', ''), grind('9')];
    const LONG = [
      number('Brühungen', '3'),
      {
        key: 'Letzter Mahlgrad',
        label: 'Letzter Mahlgrad',
        shown: 'zwischen sieben und acht Umdrehungen',
      },
    ];

    async function showBefore(
      width: number,
      cards: readonly (readonly CardValue[])[],
      labels: 'before' | 'brief' = 'before',
    ): Promise<HTMLElement> {
      refreshTextScale(document);
      const fixture = TestBed.createComponent(HostComponent);
      fixture.componentInstance.width.set(width);
      fixture.componentInstance.places.set(2);
      fixture.componentInstance.labels.set(labels);
      fixture.componentInstance.cards.set(cards);
      document.body.append(fixture.nativeElement as HTMLElement);
      await fixture.whenStable();
      // The fit is measured after the first layout.
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await fixture.whenStable();
      return fixture.nativeElement as HTMLElement;
    }

    const at = (host: HTMLElement, key: string, part: string) =>
      host.querySelector(`[data-key="${key}"] ${part}`).getBoundingClientRect();

    it('sets both in one line, the second column alike in every card', async () => {
      const host = await showBefore(258, [MILL, NEW_MILL]);
      for (const key of ['Brühungen', 'Letzter Mahlgrad']) {
        const [label, value] = [at(host, key, 'dt'), at(host, key, 'dd')];
        expect(value.left).withContext(key).toBeGreaterThan(label.right);
        expect(value.top).withContext(key).toBeLessThan(label.bottom);
      }
      const second = [
        ...host.querySelectorAll('[data-key="Letzter Mahlgrad"] dt'),
      ].map((each) => each.getBoundingClientRect().left);
      expect(second.length).toBe(2);
      expect(second[1]).toBe(second[0]);
      expect(at(host, 'Letzter Mahlgrad', 'dd').right).toBeLessThanOrEqual(
        host.firstElementChild.getBoundingClientRect().right,
      );
      host.remove();
    });

    it('keeps 10,000 brews and more in the line of their label', async () => {
      for (const [brews, size] of [
        ['999', '20px'],
        ['1.312', '18px'],
        ['10.639', '16px'],
      ]) {
        const host = await showBefore(254, [
          [number('Brühungen', brews), grind('14,5')],
        ]);
        // The digits of the app are wider than those of a test: smaller by steps.
        expect(
          getComputedStyle(host.querySelector('[data-key=Brühungen] dd'))
            .fontSize,
        ).toBe(size);
        expect(at(host, 'Brühungen', 'dd').top)
          .withContext(brews)
          .toBeLessThan(at(host, 'Brühungen', 'dt').bottom);
        expect(at(host, 'Brühungen', 'dd').right)
          .withContext(brews)
          .toBeLessThanOrEqual(at(host, 'Letzter Mahlgrad', 'dt').left);
        host.remove();
      }
    });

    it('keeps brief labels side by side on a narrow card', async () => {
      const water = ['GH', 'KH'].map((key) => ({
        ...number(key, '8,5'),
        figure: { number: '8,5', unit: '°dH' },
      }));
      const host = await showBefore(211, [water], 'brief');
      const [hardness, alkalinity] = [
        at(host, 'GH', 'dd'),
        at(host, 'KH', 'dd'),
      ];

      expect(alkalinity.top).toBe(hardness.top);
      expect(alkalinity.left).toBeGreaterThan(hardness.right);
      expect(at(host, 'GH', 'dt').bottom).toBeGreaterThan(hardness.top);
      host.remove();
    });

    it('wraps a long text instead of cutting it', async () => {
      const host = await showBefore(258, [LONG]);
      const text = host.querySelector<HTMLElement>('.text dd');

      expect(getComputedStyle(text).whiteSpace).toBe('normal');
      expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth);
      expect(at(host, 'Letzter Mahlgrad', 'dd').right).toBeLessThanOrEqual(
        host.firstElementChild.getBoundingClientRect().right,
      );
      host.remove();
    });

    it('puts one below the other on a narrow card and at large text', async () => {
      for (const [width, size] of [
        [210, ''],
        [258, '200%'],
      ] as const) {
        document.documentElement.style.fontSize = size;
        const host = await showBefore(width, [MILL]);

        expect(at(host, 'Letzter Mahlgrad', 'dt').left)
          .withContext(size)
          .toBe(at(host, 'Brühungen', 'dt').left);
        expect(at(host, 'Letzter Mahlgrad', 'dt').top)
          .withContext(size)
          .toBeGreaterThanOrEqual(at(host, 'Brühungen', 'dd').bottom - 1);
        host.remove();
      }
    });
  });
});
