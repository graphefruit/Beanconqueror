import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { EmptyStateComponent } from '../empty-state.component';

@Component({
  imports: [EmptyStateComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `<div style="width: 390px">
    <app-empty-state
      icon="beanconqueror-mill-hand"
      titleId="pane-title"
      [title]="title()"
      [text]="text()"
      [note]="note()"
      [action]="action()"
      [second]="second()"
      [hint]="hint()"
      [live]="live()"
      [quiet]="quiet()"
      (acted)="taps.push('first')"
      (secondActed)="taps.push('second')"
    />
  </div>`,
})
class HostComponent {
  public readonly title = signal('');
  public readonly text = signal('Noch keine Mühle.');
  public readonly note = signal('');
  public readonly action = signal('Mühle hinzufügen');
  public readonly second = signal('');
  public readonly hint = signal('');
  public readonly live = signal(false);
  public readonly quiet = signal(false);
  public readonly taps: string[] = [];
}

describe('EmptyStateComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  const find = <T extends HTMLElement>(selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
  const texts = (selector: string) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll(selector)].map(
      (part) => part.textContent.trim(),
    );

  async function draw(): Promise<void> {
    refreshTextScale(document);
    await fixture.whenStable();
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(fixture.nativeElement as HTMLElement);
    await draw();
  });

  afterEach(() => {
    (fixture.nativeElement as HTMLElement).remove();
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  it('is a card with the picture of 116 over its width, the sentence as a heading and the main button', () => {
    const card = find('.card').getBoundingClientRect();
    const picture = find('app-thumb').getBoundingClientRect();

    expect([picture.left, picture.top, picture.width, picture.height]).toEqual([
      card.left,
      card.top,
      card.width,
      116,
    ]);
    expect(card.width).toBe(358);
    expect(texts('h2')).toEqual(['Noch keine Mühle.']);
    expect(find('p')).toBeNull();
    expect(getComputedStyle(find('h2')).fontSize).toBe('20px');
    expect(texts('ion-button')).toEqual(['Mühle hinzufügen']);
    find('ion-button').click();
    expect(host.taps).toEqual(['first']);
  });

  it('has its sentence below a heading of its own, with a second button and a hint', async () => {
    host.title.set('Keine vorrätig');
    host.text.set('12 Bohnen liegen im Archiv.');
    host.second.set('Archiv zeigen');
    host.hint.set('Fehlt noch: Mühle');
    await draw();

    expect(find('h2').id).toBe('pane-title');
    expect(texts('h2, p, ion-button')).toEqual([
      'Keine vorrätig',
      '12 Bohnen liegen im Archiv.',
      'Mühle hinzufügen',
      'Archiv zeigen',
      'Fehlt noch: Mühle',
    ]);
    expect(find('ion-button.main').getAttribute('aria-describedby')).toBe(
      find('.hint').id,
    );
    find('ion-button.second').click();
    expect(host.taps).toEqual(['second']);
  });

  it('says once that nothing was found, and offers the way back outlined', async () => {
    host.live.set(true);
    host.text.set('Keine Mühle zu „Quarz“.');
    host.note.set('1 Mühle im Archiv passt.');
    host.action.set('Suche zurücksetzen');
    await draw();

    expect(texts('[role=status]')).toEqual([
      'Keine Mühle zu „Quarz“.1 Mühle im Archiv passt.',
    ]);
    expect(find('h2')).toBeNull();
    expect(find('app-thumb')).toBeNull();
    expect(find('ion-button')).toBeNull();
    const button = find('button.outline');
    expect(button.textContent.trim()).toBe('Suche zurücksetzen');
    button.click();
    expect(host.taps).toEqual(['first']);
  });

  it('is only a sentence where nothing is chosen', async () => {
    host.quiet.set(true);
    host.action.set('');
    await draw();

    expect(texts('h2')).toEqual(['Noch keine Mühle.']);
    expect(find('app-thumb')).toBeNull();
    expect(getComputedStyle(find('.card')).backgroundColor).toBe(
      'rgba(0, 0, 0, 0)',
    );
  });

  it('has no picture at large text', async () => {
    document.documentElement.style.fontSize = '200%';
    await draw();

    expect(find('app-thumb')).toBeNull();
    expect(texts('h2')).toEqual(['Noch keine Mühle.']);
  });
});
