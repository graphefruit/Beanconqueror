import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MultiChipGroupComponent } from '../multi-chip-group.component';

describe('MultiChipGroupComponent', () => {
  let fixture: ComponentFixture<MultiChipGroupComponent>;
  let toggled: string[];
  let added: number;

  const host = () => fixture.nativeElement as HTMLElement;
  const buttons = () => [
    ...host().querySelectorAll<HTMLButtonElement>('button'),
  ];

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

  it('reports a tapped chip and the add chip', () => {
    buttons()[2].click();
    buttons()[0].click();

    expect(toggled).toEqual(['Melodrip']);
    expect(added).toBe(1);
  });
});
