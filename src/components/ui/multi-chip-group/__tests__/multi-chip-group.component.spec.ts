import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MultiChipGroupComponent } from '../multi-chip-group.component';

describe('MultiChipGroupComponent', () => {
  let fixture: ComponentFixture<MultiChipGroupComponent>;
  let toggled: string[];
  let added: number;

  const host = () => fixture.nativeElement as HTMLElement;
  const buttons = () => [
    ...host().querySelectorAll<HTMLButtonElement>('.chips button'),
  ];
  const line = () =>
    host().querySelector<HTMLElement>('[aria-label="Suggestions for V60"]');
  const suggested = () => [
    ...(line()?.querySelectorAll<HTMLButtonElement>('button') ?? []),
  ];

  function suggest(names: string[], width: string): void {
    host().style.display = 'block';
    host().style.width = width;
    fixture.componentRef.setInput('suggestionsLabel', 'Suggestions for V60');
    fixture.componentRef.setInput(
      'suggestions',
      names.map((name) => ({ name, say: `Add ${name}` })),
    );
    fixture.detectChanges();
  }

  beforeEach(() => {
    toggled = [];
    added = 0;
    fixture = TestBed.createComponent(MultiChipGroupComponent);
    fixture.componentRef.setInput('addLabel', 'Add accessory');
    fixture.componentRef.setInput('chips', [
      { name: 'Paper', pressed: true },
      { name: 'Melodrip', pressed: false },
    ]);
    fixture.componentInstance.toggled.subscribe((name) => toggled.push(name));
    fixture.componentInstance.add.subscribe(() => added++);
    fixture.detectChanges();
  });

  it('has toggle chips and the add chip last, named by the heading of the page alone', () => {
    // A group of its own would say "Accessories" a second time.
    expect(host().querySelector('[role="group"]')).toBeNull();
    expect(host().querySelector('[aria-label]')).toBeNull();
    expect(buttons().map((chip) => chip.textContent?.trim())).toEqual([
      'Paper',
      'Melodrip',
      'Add accessory',
    ]);
    expect(buttons().map((chip) => chip.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
      null,
    ]);
  });

  it('marks a chosen chip with a tick as well as its pressed state', () => {
    expect(buttons().map((chip) => chip.querySelector('svg') !== null)).toEqual(
      [true, false, true],
    );
  });

  it('shows no line of suggestions without suggestions', () => {
    expect(host().querySelectorAll('[role="group"]').length).toBe(0);
  });

  it('suggests up to three tools under their label, between the chips and the one to add', () => {
    suggest(['Kettle', 'Cloth', 'Scale', 'Timer'], '600px');

    expect(buttons().map((chip) => chip.textContent?.trim())).toEqual([
      'Paper',
      'Melodrip',
      'Kettle',
      'Cloth',
      'Scale',
      'Add accessory',
    ]);
    expect(suggested().map((chip) => chip.getAttribute('aria-label'))).toEqual([
      'Add Kettle',
      'Add Cloth',
      'Add Scale',
    ]);
    const label = host()
      .querySelector('.suggest-label')
      .getBoundingClientRect();
    expect(label.top).toBeGreaterThanOrEqual(
      buttons()[1].getBoundingClientRect().bottom,
    );
    expect(label.bottom).toBeLessThanOrEqual(
      suggested()[0].getBoundingClientRect().top,
    );
    // They share their lines with the chip to add.
    expect(buttons()[5].getBoundingClientRect().top).toBe(
      suggested()[2].getBoundingClientRect().top,
    );
  });

  it('wraps what does not fit into a line, and a name longer than one', () => {
    suggest(['Kettle', 'A very long name of a pouring kettle'], '200px');

    const { right } = host().getBoundingClientRect();
    for (const chip of suggested()) {
      expect(chip.getBoundingClientRect().right).toBeLessThanOrEqual(right);
      expect(chip.scrollWidth).toBeLessThanOrEqual(chip.clientWidth);
    }
    expect(suggested()[1].getBoundingClientRect().top).toBeGreaterThan(
      suggested()[0].getBoundingClientRect().top,
    );
  });

  it('reports a taken suggestion and moves the focus to its chip', () => {
    suggest(['Kettle'], '600px');
    fixture.componentInstance.toggled.subscribe((name) => {
      fixture.componentRef.setInput('chips', [
        { name: 'Paper', pressed: true },
        { name: 'Melodrip', pressed: false },
        { name, pressed: true },
      ]);
      fixture.componentRef.setInput('suggestions', []);
    });

    line()?.querySelector('button')?.click();
    fixture.detectChanges();

    expect(toggled).toEqual(['Kettle']);
    expect(document.activeElement?.textContent?.trim()).toBe('Kettle');
  });

  it('reports a tapped chip and the add chip', () => {
    buttons()[1].click();
    buttons()[2].click();

    expect(toggled).toEqual(['Melodrip']);
    expect(added).toBe(1);
  });
});
