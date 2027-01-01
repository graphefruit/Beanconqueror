import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { defineCustomElement as defineButton } from '@ionic/core/components/ion-button.js';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { EmptyStateComponent } from '../empty-state.component';

@Component({
  imports: [EmptyStateComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../app/app.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<div [style.width.px]="width()">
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
      [unheaded]="unheaded()"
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
  public readonly unheaded = signal(false);
  public readonly width = signal(390);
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
    document.documentElement.classList.remove('md', 'bq-tablet');
    refreshTextScale(document);
  });

  /** The button as Ionic draws it. */
  async function drawnButton(): Promise<HTMLElement> {
    document.documentElement.classList.add('md');
    defineButton();
    const button = find('ion-button.main');
    for (let frame = 0; frame < 60; frame++) {
      await new Promise((done) => requestAnimationFrame(done));
      if (button.classList.contains('hydrated')) {
        break;
      }
    }
    return button;
  }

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
    expect(texts('h2, p, ion-button, .hint')).toEqual([
      'Keine vorrätig',
      '12 Bohnen liegen im Archiv.',
      'Mühle hinzufügen',
      'Archiv zeigen',
      'Fehlt noch: Mühle',
    ]);
    find('ion-button.second').click();
    expect(host.taps).toEqual(['second']);
  });

  it('says the hint with the button itself, also once it changes, and not a second time', async () => {
    host.hint.set('Fehlt noch: Mühle');
    await draw();
    const button = await drawnButton();
    const said = () =>
      button.shadowRoot
        .querySelector('button')
        .getAttribute('aria-description');

    expect(said()).toBe('Fehlt noch: Mühle');
    expect(find('.hint').getAttribute('aria-hidden')).toBe('true');

    host.hint.set('Fehlt noch: Bohne');
    await draw();
    await new Promise((done) => requestAnimationFrame(done));
    expect(said()).toBe('Fehlt noch: Bohne');
  });

  it('has the round button of the app on every page', async () => {
    const button = getComputedStyle(await drawnButton());

    expect(button.getPropertyValue('--border-radius').trim()).toBe('9999px');
    expect([button.fontSize, button.fontWeight]).toEqual(['16px', '600']);
  });

  it('starts its button with the words on a tablet, up to 480 wide', async () => {
    document.documentElement.classList.add('bq-tablet');
    host.width.set(700);
    await draw();
    const button = (await drawnButton()).getBoundingClientRect();

    expect(button.width).toBe(480);
    expect(button.left).toBe(find('h2').getBoundingClientRect().left);
  });

  it('has no heading of its own where the page names the list right above', async () => {
    const look = () => {
      const style = getComputedStyle(find('.lead'));
      return `${style.fontSize}/${style.fontWeight}/${style.color}`;
    };
    const headed = look();
    host.unheaded.set(true);
    await draw();

    expect(find('h1, h2, h3, [role=heading]')).toBeNull();
    expect(find('p.lead').textContent).toBe('Noch keine Mühle.');
    expect(look()).toBe(headed);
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
    const look = (part: string) => {
      const { fontSize, color } = getComputedStyle(find(part));
      return [fontSize, color];
    };
    expect(look('.note')).toEqual(['14px', 'rgb(74, 56, 44)']);
    expect(look('p:not(.note)')).toEqual(['16px', 'rgb(33, 25, 20)']);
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
