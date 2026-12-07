import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  ChoiceRowsComponent,
  ChoiceRowsOption,
} from '../choice-rows.component';

@Component({
  imports: [ChoiceRowsComponent],
  template: `<p id="title">Period</p>
    <app-choice-rows
      labelledBy="title"
      [options]="options"
      [value]="value()"
      (chosen)="chosen.push($event)"
    />`,
})
class HostComponent {
  public readonly rows = viewChild.required(ChoiceRowsComponent<string>);
  public readonly options: ChoiceRowsOption<string>[] = [
    { value: 'all', label: 'All time', hint: 'since March 2019' },
    { value: 'month', label: 'This month' },
    { value: 'year', label: 'This year', hint: '2026' },
  ];
  public readonly value = signal('month');
  public readonly chosen: string[] = [];
}

@Component({
  imports: [ChoiceRowsComponent],
  template: `<app-choice-rows
    [options]="options"
    (chosen)="chosen.push($event)"
  />`,
})
class DisabledHostComponent {
  public readonly options: ChoiceRowsOption<string>[] = [
    { value: 'all', label: 'Everything', hint: 'Taken.', disabled: true },
    { value: 'espresso', label: 'Espresso' },
  ];
  public readonly chosen: string[] = [];
}

describe('ChoiceRowsComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function rows(): HTMLElement[] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        '[role=radio]',
      ),
    ];
  }

  function press(row: HTMLElement, key: string): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
    });
    row.dispatchEvent(event);
    return event;
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  it('is a radio group named by its title, with the chosen row checked', () => {
    const group = (fixture.nativeElement as HTMLElement).querySelector(
      '[role=radiogroup]',
    );
    expect(group?.getAttribute('aria-labelledby')).toBe('title');
    expect(rows().map((row) => row.getAttribute('aria-checked'))).toEqual([
      'false',
      'true',
      'false',
    ]);
    expect(rows()[0].textContent).toContain('since March 2019');
  });

  it('can be reached with Tab on the chosen row only', () => {
    expect(rows().map((row) => row.tabIndex)).toEqual([-1, 0, -1]);
  });

  it('moves only the focus with the arrow keys and chooses nothing', async () => {
    rows()[1].focus();
    const event = press(rows()[1], 'ArrowDown');
    await fixture.whenStable();

    expect(event.defaultPrevented).toBeTrue();
    expect(document.activeElement).toBe(rows()[2]);
    expect(fixture.componentInstance.chosen).toEqual([]);
    expect(rows()[1].getAttribute('aria-checked')).toBe('true');

    press(rows()[2], 'ArrowDown');
    await fixture.whenStable();
    expect(document.activeElement).toBe(rows()[0]);

    press(rows()[0], 'ArrowUp');
    press(rows()[2], 'Home');
    await fixture.whenStable();
    expect(document.activeElement).toBe(rows()[0]);
    press(rows()[0], 'End');
    await fixture.whenStable();
    expect(document.activeElement).toBe(rows()[2]);
    expect(rows().map((row) => row.tabIndex)).toEqual([-1, -1, 0]);
    expect(fixture.componentInstance.chosen).toEqual([]);
  });

  it('chooses the focused row with Space or Enter', async () => {
    rows()[1].focus();
    press(rows()[1], 'ArrowUp');
    await fixture.whenStable();
    expect(press(rows()[0], ' ').defaultPrevented).toBeTrue();
    press(rows()[0], 'Enter');

    expect(fixture.componentInstance.chosen).toEqual(['all', 'all']);
  });

  it('chooses a row on a tap, also the chosen one', () => {
    rows()[2].click();
    rows()[1].click();

    expect(fixture.componentInstance.chosen).toEqual(['year', 'month']);
  });

  it('leaves other keys alone', () => {
    expect(press(rows()[1], 'a').defaultPrevented).toBeFalse();
    expect(press(rows()[1], 'Tab').defaultPrevented).toBeFalse();
  });

  it('focuses a row by its value and brings the chosen row into view', async () => {
    const component = fixture.componentInstance.rows();
    const reveal = spyOn(rows()[1], 'scrollIntoView');

    component.reveal();
    component.focus('year');
    await fixture.whenStable();

    expect(reveal).toHaveBeenCalledWith({ block: 'nearest' });
    expect(document.activeElement).toBe(rows()[2]);
    component.focus('none');
    expect(document.activeElement).toBe(rows()[2]);
  });

  it('names each row by its label alone and describes it by its hint', () => {
    const [first, second] = rows();
    const label = (row: HTMLElement, attribute: string) =>
      document.getElementById(row.getAttribute(attribute) ?? '')?.textContent;

    expect(label(first, 'aria-labelledby')).toBe('All time');
    expect(label(first, 'aria-describedby')).toBe('since March 2019');
    expect(label(second, 'aria-labelledby')).toBe('This month');
    expect(second.hasAttribute('aria-describedby')).toBeFalse();
  });

  it('keeps a disabled row readable and focusable, but chooses nothing with it', async () => {
    const disabled = TestBed.createComponent(DisabledHostComponent);
    document.body.appendChild(disabled.nativeElement);
    await disabled.whenStable();
    const [taken, free] = [
      ...(disabled.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        '[role=radio]',
      ),
    ];

    expect(taken.getAttribute('aria-disabled')).toBe('true');
    expect(taken.tabIndex).toBe(0);
    taken.click();
    taken.focus();
    press(taken, 'Enter');
    free.click();

    expect(document.activeElement).toBe(taken);
    expect(disabled.componentInstance.chosen).toEqual(['espresso']);
    expect(free.hasAttribute('aria-disabled')).toBeFalse();
    (disabled.nativeElement as HTMLElement).remove();
  });
});
