import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { ChipGroupComponent } from '../chip-group.component';

describe('ChipGroupComponent', () => {
  let fixture: ComponentFixture<ChipGroupComponent<string>>;
  let chosen: string[];

  function chips(): HTMLButtonElement[] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ];
  }

  function press(key: string): void {
    chips()
      .find((chip) => chip.tabIndex === 0)
      ?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }

  beforeEach(() => {
    chosen = [];
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    fixture = TestBed.createComponent(ChipGroupComponent<string>);
    fixture.componentRef.setInput('label', 'Kind of scale');
    fixture.componentRef.setInput('options', [
      { value: 'a', label: 'A' },
      { value: 'b', label: 'B' },
      { value: 'c', label: 'C' },
    ]);
    fixture.componentRef.setInput('value', 'b');
    fixture.componentInstance.value.subscribe((value) => chosen.push(value));
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  it('is a named radio group, Tab reaches only the chosen chip', () => {
    const group = (fixture.nativeElement as HTMLElement).querySelector(
      '[role="radiogroup"]',
    );
    expect(group?.getAttribute('aria-label')).toBe('Kind of scale');
    expect(chips().map((chip) => chip.getAttribute('aria-checked'))).toEqual([
      'false',
      'true',
      'false',
    ]);
    expect(chips().map((chip) => chip.tabIndex)).toEqual([-1, 0, -1]);
    // Chips of text only, as every redesigned chip: no radio circle before them.
    expect(chips().map((chip) => chip.textContent?.trim())).toEqual([
      'A',
      'B',
      'C',
    ]);
    expect(chips().every((chip) => chip.childElementCount === 0)).toBeTrue();
  });

  it('chooses by tap', () => {
    chips()[2].click();
    expect(chosen).toEqual(['c']);
  });

  it('chooses the neighbour with the arrow keys, round the ends, and keeps the focus on it', async () => {
    press('ArrowRight');
    press('ArrowUp');
    fixture.componentRef.setInput('value', 'a');
    fixture.detectChanges();
    press('ArrowLeft');
    press('Tab');
    expect(chosen).toEqual(['c', 'a', 'c']);
    fixture.componentRef.setInput('value', 'c');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(chips()[2]);
  });

  it('lets the first chip take the focus while none is chosen', () => {
    fixture.componentRef.setInput('value', 'x');
    fixture.detectChanges();
    expect(chips().map((chip) => chip.tabIndex)).toEqual([0, -1, -1]);
    fixture.componentInstance.focus();
    expect(document.activeElement).toBe(chips()[0]);
  });
});
