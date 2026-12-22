import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ArchiveRowComponent } from '../archive-row.component';

describe('ArchiveRowComponent', () => {
  let fixture: ComponentFixture<ArchiveRowComponent>;

  beforeEach(async () => {
    fixture = TestBed.createComponent(ArchiveRowComponent);
    fixture.componentRef.setInput('label', 'Archiv · 4 Zubereitungen');
    fixture.componentRef.setInput('say', 'Archiv, 4 Zubereitungen');
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('is one button that shows the count and says it without the dot', () => {
    const button = (fixture.nativeElement as HTMLElement).querySelector(
      'button',
    );
    // In pieces, so the dot never ends a line.
    expect(
      [...button.querySelectorAll('.piece')].map((piece) => piece.textContent),
    ).toEqual(['Archiv', '4 Zubereitungen']);
    expect(button.getAttribute('aria-label')).toBe('Archiv, 4 Zubereitungen');
    expect(
      [...button.querySelectorAll('ion-icon')].every(
        (icon) => icon.getAttribute('aria-hidden') === 'true',
      ),
    ).toBeTrue();

    let opened = 0;
    fixture.componentInstance.opened.subscribe(() => opened++);
    button.click();
    expect(opened).toBe(1);
  });

  it('lies in the raster of the rows: symbol in the picture column, text at the text edge (V5 T10)', () => {
    const tokens: Record<string, string> = {
      '--bq-space-1': '4px',
      '--bq-space-2': '8px',
      '--bq-space-4': '16px',
      '--bq-space-6': '24px',
      '--bq-space-8': '32px',
      '--bq-space-12': '48px',
    };
    for (const [name, value] of Object.entries(tokens)) {
      document.documentElement.style.setProperty(name, value);
    }
    try {
      const button = (fixture.nativeElement as HTMLElement).querySelector(
        'button',
      );
      const [symbol, chevron] = [...button.querySelectorAll('ion-icon')];
      expect(getComputedStyle(button).minHeight).toBe('56px');
      expect(getComputedStyle(button).paddingInlineStart).toBe('16px');
      // 20 in the middle of the column of 40 of the pictures.
      expect(symbol.getBoundingClientRect().width).toBe(40);
      // 16 in the column of 24 of the arrow ⌄.
      expect(chevron.getBoundingClientRect().width).toBe(24);
    } finally {
      for (const name of Object.keys(tokens)) {
        document.documentElement.style.removeProperty(name);
      }
    }
  });
});
