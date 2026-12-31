import { TestBed } from '@angular/core/testing';

import { HeaderComponent } from '../header.component';

describe('HeaderComponent', () => {
  it('shows the title as the level-1 heading of the screen', () => {
    const fixture = TestBed.createComponent(HeaderComponent);
    fixture.componentRef.setInput('title', 'Beans');
    fixture.detectChanges();

    const heading = (fixture.nativeElement as HTMLElement).querySelector(
      '[role="heading"]',
    );

    expect(heading?.getAttribute('aria-level')).toBe('1');
    expect(heading?.textContent.trim()).toBe('Beans');
    // Older pages wrap a long title.
    expect(heading?.classList).toContain('wrap');
  });

  it('keeps the title of a redesigned page on one line', () => {
    const fixture = TestBed.createComponent(HeaderComponent);
    fixture.componentRef.setInput('title', 'Appearance & accessibility');
    fixture.componentRef.setInput('singleLine', '');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    // The head block (_bq-blocks.scss) ends a long title in an ellipsis.
    expect(element.querySelector('ion-toolbar').classList).toContain('bq-head');
    expect(element.querySelector('[role="heading"]').classList).not.toContain(
      'wrap',
    );
  });

  it('has no heading when the page shows its title below the head', () => {
    const fixture = TestBed.createComponent(HeaderComponent);
    fixture.componentRef.setInput('title', '');
    fixture.detectChanges();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[role="heading"]'),
    ).toBeNull();
  });

  it('takes the large title of a tab from the head blocks', () => {
    const fixture = TestBed.createComponent(HeaderComponent);
    fixture.componentRef.setInput('title', 'Profile');
    fixture.componentRef.setInput('main', '');
    fixture.detectChanges();

    const toolbar = (fixture.nativeElement as HTMLElement).querySelector(
      'ion-toolbar',
    );
    expect(toolbar.classList).toContain('bq-head');
    expect(toolbar.classList).toContain('bq-head--main');
  });
});
