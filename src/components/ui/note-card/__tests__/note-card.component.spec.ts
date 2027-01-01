import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { NoteCardComponent } from '../note-card.component';

@Component({
  imports: [NoteCardComponent],
  template: `<app-note-card><p>Plain</p></app-note-card>
    <app-note-card warn heading="Still prefilled"
      ><p>Warned</p></app-note-card
    >`,
})
class HostComponent {}

describe('NoteCardComponent', () => {
  it('has the sign and the title of a warning only where it is one', async () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const [note, warning] = (
      fixture.nativeElement as HTMLElement
    ).querySelectorAll('app-note-card');

    expect(note.querySelector('ion-icon')?.name).toBe(
      'information-circle-outline',
    );
    expect(note.querySelector('h3')).toBeNull();
    expect(note.textContent?.trim()).toBe('Plain');
    expect(warning.querySelector('ion-icon')?.name).toBe('warning-outline');
    expect(warning.querySelector('h3')?.textContent).toBe('Still prefilled');
    // Read in its place, not as something that has just happened.
    expect(warning.hasAttribute('role')).toBeFalse();
  });
});
