import { ComponentFixture, TestBed } from '@angular/core/testing';

import { EmptyStateComponent } from '../empty-state.component';

describe('EmptyStateComponent', () => {
  let fixture: ComponentFixture<EmptyStateComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(EmptyStateComponent);
    fixture.componentRef.setInput('icon', 'beanconqueror-preparation-v60');
    fixture.componentRef.setInput('text', 'Noch keine Zubereitungen.');
    await settle();
  });

  it('shows the faded picture and the sentence, without a button unless given', async () => {
    expect(element().querySelector('.tile').getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(element().querySelector('p').textContent).toBe(
      'Noch keine Zubereitungen.',
    );
    expect(element().querySelector('p').getAttribute('role')).toBeNull();
    expect(element().querySelector('button')).toBeNull();

    fixture.componentRef.setInput('action', 'Erste Zubereitung anlegen');
    fixture.componentRef.setInput('live', true);
    await settle();
    let acted = 0;
    fixture.componentInstance.acted.subscribe(() => acted++);
    const button = element().querySelector('button');
    expect(button.textContent.trim()).toBe('Erste Zubereitung anlegen');
    button.click();
    expect(acted).toBe(1);
    expect(element().querySelector('p').getAttribute('role')).toBe('status');
  });

  it('shows a heading above the sentence only when given', async () => {
    expect(element().querySelector('h2')).toBeNull();
    fixture.componentRef.setInput('title', 'Noch keine Mühle');
    fixture.componentRef.setInput('titleId', 'mill-pane-title');
    await settle();
    const title = element().querySelector('h2');
    expect(title.textContent.trim()).toBe('Noch keine Mühle');
    expect(title.id).toBe('mill-pane-title');
    expect(title.nextElementSibling.tagName).toBe('P');
  });
});
