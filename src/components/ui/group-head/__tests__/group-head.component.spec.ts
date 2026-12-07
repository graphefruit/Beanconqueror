import { ComponentFixture, TestBed } from '@angular/core/testing';

import { GroupHeadComponent } from '../group-head.component';

describe('GroupHeadComponent', () => {
  let fixture: ComponentFixture<GroupHeadComponent>;

  beforeEach(async () => {
    fixture = TestBed.createComponent(GroupHeadComponent);
    fixture.componentRef.setInput('label', 'Im Archiv');
    fixture.componentRef.setInput('count', 1);
    fixture.componentRef.setInput('say', 'Im Archiv, 1 Zubereitung');
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('is a heading of level 2 with the count, named without the dot', () => {
    const heading = (fixture.nativeElement as HTMLElement).querySelector('h2');
    expect(heading.textContent.replace(/\s+/g, ' ').trim()).toBe(
      'Im Archiv · 1',
    );
    expect(heading.getAttribute('aria-label')).toBe('Im Archiv, 1 Zubereitung');
  });
});
