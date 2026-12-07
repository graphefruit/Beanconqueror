import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ChoiceRowsComponent, ChoiceRowsItem } from '../choice-rows.component';

@Component({
  imports: [ChoiceRowsComponent],
  template: `<app-choice-rows
    #choice
    label="Use for"
    [rows]="rows()"
    [value]="value()"
    (chosen)="chosen.push($event)"
  />`,
})
class HostComponent {
  public readonly rows = signal<ChoiceRowsItem<string>[]>([
    { value: 'all', label: 'Everything', hint: 'Taken.', disabled: true },
    { value: 'espresso', label: 'Espresso', hint: 'Espresso.\nSwap.' },
    { value: 'filter', label: 'Filter' },
  ]);
  public readonly value = signal('filter');
  public readonly chosen: string[] = [];
}

async function setup() {
  TestBed.configureTestingModule({ imports: [HostComponent] });
  const fixture = TestBed.createComponent(HostComponent);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  document.body.appendChild(element);
  const radios = () => [
    ...element.querySelectorAll<HTMLElement>('[role="radio"]'),
  ];
  return { fixture, element, radios };
}

function press(target: HTMLElement, key: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

describe('ChoiceRowsComponent', () => {
  it('is a named group of radios with the chosen one checked and in the tab order', async () => {
    const { element, radios } = await setup();

    expect(
      element.querySelector('[role="radiogroup"]')?.getAttribute('aria-label'),
    ).toBe('Use for');
    expect(radios().map((radio) => radio.getAttribute('aria-checked'))).toEqual(
      ['false', 'false', 'true'],
    );
    expect(radios().map((radio) => radio.tabIndex)).toEqual([-1, -1, 0]);
    expect(radios()[0].getAttribute('aria-disabled')).toBe('true');
    const hint = element.querySelector(
      `#${radios()[1].getAttribute('aria-describedby')}`,
    );
    expect(hint?.textContent).toBe('Espresso.\nSwap.');
    expect(radios()[2].hasAttribute('aria-describedby')).toBeFalse();
  });

  it('moves the focus with the arrow keys without choosing', async () => {
    const { fixture, radios } = await setup();
    radios()[2].focus();

    press(radios()[2], 'ArrowDown');
    await fixture.whenStable();
    expect(document.activeElement).toBe(radios()[0]);
    press(radios()[0], 'ArrowUp');
    press(radios()[2], 'Home');
    await fixture.whenStable();
    expect(document.activeElement).toBe(radios()[0]);
    press(radios()[0], 'End');
    await fixture.whenStable();
    expect(document.activeElement).toBe(radios()[2]);
    press(radios()[2], 'ArrowLeft');
    await fixture.whenStable();

    expect(document.activeElement).toBe(radios()[1]);
    expect(radios()[1].tabIndex).toBe(0);
    expect(fixture.componentInstance.chosen).toEqual([]);
    fixture.nativeElement.remove();
  });

  it('chooses with Space, Enter or a tap, never a disabled row', async () => {
    const { fixture, radios } = await setup();
    radios()[1].focus();

    press(radios()[1], ' ');
    press(radios()[1], 'Enter');
    radios()[2].click();
    radios()[0].click();
    press(radios()[0], 'Enter');

    expect(fixture.componentInstance.chosen).toEqual([
      'espresso',
      'espresso',
      'filter',
    ]);
    fixture.nativeElement.remove();
  });

  it('focuses the chosen row on request, the first without one', async () => {
    const { fixture, radios } = await setup();
    const rows = fixture.debugElement.children[0]
      .componentInstance as ChoiceRowsComponent<string>;

    rows.focusChosen();
    expect(document.activeElement).toBe(radios()[2]);

    fixture.componentInstance.value.set('none');
    await fixture.whenStable();
    radios()[2].blur();
    expect(radios()[2].tabIndex).toBe(0);
    fixture.nativeElement.remove();
  });
});
