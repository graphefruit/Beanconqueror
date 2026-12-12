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
    expect(button.textContent.trim()).toBe('Archiv · 4 Zubereitungen');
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
});
