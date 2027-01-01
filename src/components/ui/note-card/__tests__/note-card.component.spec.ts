import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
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

  it('has the sign above the words at large text, which take the width', async () => {
    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
    const note = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLElement>('app-note-card');
    note.style.setProperty('--bq-space-1', '4px');
    const sign = note.querySelector('ion-icon').getBoundingClientRect();
    const words = note.querySelector('.body').getBoundingClientRect();
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);

    expect(words.top).toBeGreaterThanOrEqual(sign.bottom);
    expect(words.left).toBe(sign.left);
  });
});
