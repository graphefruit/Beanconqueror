import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MultiChipGroupComponent } from '../multi-chip-group.component';

describe('MultiChipGroupComponent', () => {
  let fixture: ComponentFixture<MultiChipGroupComponent>;
  let toggled: string[];
  let added: number;

  const host = () => fixture.nativeElement as HTMLElement;
  const buttons = () => [
    ...host().querySelectorAll<HTMLButtonElement>(
      '[aria-label="Accessories"] button',
    ),
  ];
  const line = () =>
    host().querySelector<HTMLElement>('[aria-label="Suggestions for V60"]');
  const shownSuggestions = () =>
    [...(line()?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
      .filter((button) => !button.hidden)
      .map((button) => button.getAttribute('aria-label'));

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
    fixture.componentRef.setInput('label', 'Accessories');
    fixture.componentRef.setInput('addLabel', 'Add accessory');
    fixture.componentRef.setInput('chips', [
      { name: 'Paper', pressed: true },
      { name: 'Melodrip', pressed: false },
    ]);
    fixture.componentInstance.toggled.subscribe((name) => toggled.push(name));
    fixture.componentInstance.add.subscribe(() => added++);
    fixture.detectChanges();
  });

  it('is a named group with the add chip first and toggle chips after it', () => {
    expect(
      host().querySelector('[role="group"]')?.getAttribute('aria-label'),
    ).toBe('Accessories');
    expect(buttons().map((chip) => chip.textContent?.trim())).toEqual([
      'Add accessory',
      'Paper',
      'Melodrip',
    ]);
    expect(buttons().map((chip) => chip.getAttribute('aria-pressed'))).toEqual([
      null,
      'true',
      'false',
    ]);
  });

  it('marks a chosen chip with a tick as well as its pressed state', () => {
    expect(buttons().map((chip) => chip.querySelector('svg') !== null)).toEqual(
      [true, true, false],
    );
  });

  it('shows no line of suggestions without suggestions', () => {
    expect(host().querySelectorAll('[role="group"]').length).toBe(1);
  });

  it('suggests up to three tools in one named line above the chips', () => {
    suggest(['Kettle', 'Cloth', 'Scale', 'Timer'], '600px');

    expect(line()?.compareDocumentPosition(buttons()[0])).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(shownSuggestions()).toEqual([
      'Add Kettle',
      'Add Cloth',
      'Add Scale',
    ]);
  });

  it('leaves out the suggestions that do not fit into the line', () => {
    suggest(['Kettle', 'A very long name of a pouring kettle'], '240px');

    expect(shownSuggestions()).toEqual(['Add Kettle']);
    expect(line()?.hidden).toBeFalse();
  });

  it('leaves out the line when no suggestion fits', () => {
    suggest(['A very long name of a pouring kettle'], '120px');

    expect(line()?.hidden).toBeTrue();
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
    buttons()[2].click();
    buttons()[0].click();

    expect(toggled).toEqual(['Melodrip']);
    expect(added).toBe(1);
  });
});
