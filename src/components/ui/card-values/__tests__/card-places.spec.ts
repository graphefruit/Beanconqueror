import { Component, signal, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { CardValue, CardValuesComponent } from '../card-values.component';

/** Cards of one list, each with the same places. */
@Component({
  imports: [CardValuesComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `<div style="width: 326px">
    @for (card of cards(); track $index) {
      <app-card-values [places]="places()" [values]="card" />
    }
  </div>`,
})
class HostComponent {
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

  it('keeps the column of a value where one before it is left out, without places', async () => {
    const at = (column: number, value: CardValue) => ({ ...value, column });
    refreshTextScale(document);
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.places.set(undefined);
    fixture.componentInstance.cards.set([
      [
        at(0, number('age', '19')),
        at(1, number('roast', '3')),
        at(2, number('cost', '12')),
      ],
      [at(1, number('roast', '2')), at(2, number('cost', '9'))],
      [at(2, number('cost', '9'))],
    ]);
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;

    for (const key of ['roast', 'cost']) {
      const at = lefts(host, key);
      expect(new Set(at).size).withContext(key).toBe(1);
    }
    expect(lefts(host, 'roast')[0]).toBeGreaterThan(lefts(host, 'cost')[0]);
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
});
