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

  it('offers a reset as the main button, a sentence about the archive before it', async () => {
    fixture.componentRef.setInput('text', 'Keine Treffer für „Siphon“.');
    fixture.componentRef.setInput(
      'note',
      '1 passende Zubereitung liegt im Archiv.',
    );
    fixture.componentRef.setInput('action', 'Filter zurücksetzen');
    fixture.componentRef.setInput('main', true);
    await settle();
    let acted = 0;
    fixture.componentInstance.acted.subscribe(() => acted++);

    expect(element().querySelector('button.outline')).toBeNull();
    const button = element().querySelector<HTMLElement>('ion-button.main');
    expect(button.textContent.trim()).toBe('Filter zurücksetzen');
    expect(button.getAttribute('expand')).toBe('block');
    button.click();
    expect(acted).toBe(1);

    const note = element().querySelector('p.note');
    expect(note.textContent.trim()).toBe(
      '1 passende Zubereitung liegt im Archiv.',
    );
    expect(note.previousElementSibling.textContent).toBe(
      'Keine Treffer für „Siphon“.',
    );
    expect(note.nextElementSibling).toBe(button);
  });

  it('has no sentence about the archive unless given', () => {
    expect(element().querySelector('p.note')).toBeNull();
  });
  it('puts the hint below the button, which it describes', async () => {
    fixture.componentRef.setInput('text', '');
    fixture.componentRef.setInput('action', 'Einrichten');
    fixture.componentRef.setInput('hint', 'Fehlt noch: Mühle');
    await settle();

    const button = element().querySelector('button.outline');
    const hint = element().querySelector('p.hint');
    expect(button.nextElementSibling).toBe(hint);
    expect(hint.textContent.trim()).toBe('Fehlt noch: Mühle');
    expect(button.getAttribute('aria-describedby')).toBe(hint.id);

    fixture.componentRef.setInput('hint', '');
    await settle();
    expect(element().querySelector('p.hint')).toBeNull();
    expect(button.getAttribute('aria-describedby')).toBeNull();
  });
});
