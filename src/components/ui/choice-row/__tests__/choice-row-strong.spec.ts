import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { addIcons } from 'ionicons';
import { cafeOutline } from 'ionicons/icons';

import type { Sentence } from '../../../../interfaces/i18n/sentence';
import { ChoiceRowComponent } from '../choice-row.component';

const STOPS: Sentence = ['The app stops at ', { number: '36', unit: 'g' }];

/** On a card of 358, with the tokens and shared classes of the app. */
@Component({
  imports: [ChoiceRowComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  // Of the styles that tests do not load: the class of the app and the reset of Ionic.
  styles: `
    .visually-hidden {
      position: absolute;
    }
    * {
      box-sizing: border-box;
    }
  `,
  template: `<div [dir]="dir()" [style.width.px]="width()">
    <app-choice-row
      strong
      controlId="brew-machine"
      [flush]="flush()"
      [icon]="icon()"
      [label]="label()"
      [description]="description()"
      [valueLabel]="state()"
      [warn]="warn()"
      [said]="said()"
      (opened)="opened = opened + 1"
    />
  </div>`,
})
class HostComponent {
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly width = signal(358);
  public readonly flush = signal(false);
  public readonly icon = signal('cafe-outline');
  public readonly label = signal<Sentence>('Control · P1');
  public readonly description = signal<Sentence>(STOPS);
  public readonly state = signal('on');
  public readonly warn = signal(false);
  public readonly said = signal('');
  public opened = 0;
}

describe('ChoiceRowComponent led by its name', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function find(selector: string): HTMLElement {
    const found = element().querySelector<HTMLElement>(selector);
    if (!found) {
      throw new Error(`There is no ${selector}`);
    }
    return found;
  }

  function box(selector: string): DOMRect {
    return find(selector).getBoundingClientRect();
  }

  /** How far the middle of a part lies below the top of the row. */
  function middle(selector: string): number {
    const { top, height } = box(selector);
    return top + height / 2 - box('app-choice-row').top;
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    addIcons({ cafeOutline });
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(element());
    await render();
  });

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    element().remove();
  });

  it('is 56 high, sign, state and arrow in the middle beside the two lines', () => {
    expect(box('app-choice-row').height).toBe(56);
    for (const part of ['.sign', '.words', '.value', 'svg']) {
      expect(middle(part)).withContext(part).toBeCloseTo(28, 0);
    }
    expect(box('.sign').width).toBe(24);
    expect(box('.sign').left - box('app-choice-row').left).toBe(12);
    expect(box('.words').left - box('.sign').right).toBe(9);
    expect(box('app-choice-row').right - box('svg').right).toBe(10);
  });

  it('is more compact on the card of a narrow phone', async () => {
    host.width.set(296);
    await render();

    expect(box('.sign').left - box('app-choice-row').left).toBe(8);
    expect(box('.words').left - box('.sign').right).toBe(6);
    expect(getComputedStyle(find('.label')).fontSize).toBe('14px');
  });

  it('stands flush with the title above it, and its key reaches a little beyond the words', async () => {
    host.icon.set('');
    host.flush.set(true);
    await render();

    const row = box('app-choice-row');
    expect(row.height).toBe(52);
    expect(box('.words').left).toBe(row.left);
    expect(box('svg').right).toBe(row.right);
    expect(row.left - box('.choice').left).toBe(8);
    expect(box('.choice').right - row.right).toBe(8);
  });

  it('goes by the width of its card also flush, which leaves it 12 less at each edge', async () => {
    const size = () => getComputedStyle(find('.label')).fontSize;
    host.flush.set(true);
    host.width.set(358 - 24);
    await render();
    expect(size()).toBe('15px');
    expect(box('svg').left - box('.value').right).toBe(9);

    host.width.set(296 - 24);
    await render();
    expect(size()).toBe('14px');
    expect(box('svg').left - box('.value').right).toBe(6);
  });

  it('sets its name strong, the line below it and the state small', () => {
    const name = getComputedStyle(find('.label'));
    expect([name.fontSize, name.fontWeight]).toEqual(['15px', '600']);
    for (const part of ['.description', '.value']) {
      expect(getComputedStyle(find(part)).fontSize).toBe('13px');
    }
    expect(box('.description').top).toBeCloseTo(box('.label').bottom, 0);
  });

  it('shows the numbers of its name and its line in the digits of values', async () => {
    expect(find('.description .bq-figure').textContent.trim()).toBe('36 g');

    host.label.set(['Webhook stops at ', { number: '36', unit: 'g' }]);
    await render();
    expect(find('.label .bq-figure').textContent.trim()).toBe('36 g');
  });

  it('begins with its name without a sign, and shows no state where there is none', async () => {
    host.icon.set('');
    host.state.set('');
    await render();

    expect(box('.words').left - box('app-choice-row').left).toBe(12);
    expect(element().querySelector('.value')).toBeNull();
    expect(find('button').getAttribute('aria-label')).toBe(
      'Control, P1, The app stops at 36 g',
    );
  });

  it('is named with all that it shows, or as said', async () => {
    const button = find('button');
    expect(button.getAttribute('aria-label')).toBe(
      'Control, P1, The app stops at 36 g, on',
    );
    expect(button.getAttribute('aria-describedby')).toBeNull();
    expect(find('.sign').getAttribute('aria-hidden')).toBe('true');

    host.said.set('Control, P1, machine on');
    await render();
    expect(button.getAttribute('aria-label')).toBe('Control, P1, machine on');
  });

  it('shows the words that it is named with in one piece, so speech input finds it', () => {
    const words = (text: string) =>
      text.replace(/[·,]/g, ' ').replace(/\s+/g, ' ').trim();
    const button = find('button');

    expect(words(button.textContent)).toBe(words(button.ariaLabel));
  });

  it('opens with a tap up to the edges of its card', () => {
    find('app-choice-row').scrollIntoView();
    const { left, right, top, bottom } = box('app-choice-row');
    for (const [x, y] of [
      [left + 1, (top + bottom) / 2],
      [right - 1, (top + bottom) / 2],
      [(left + right) / 2, top + 1],
      [(left + right) / 2, bottom - 1],
    ]) {
      (document.elementFromPoint(x, y) as HTMLElement).click();
    }
    expect(host.opened).toBe(4);
  });

  it('warns of how it stands with the sign for that in the place of its own', async () => {
    host.state.set('nicht erreichbar');
    host.warn.set(true);
    await render();

    expect((find('.sign') as HTMLIonIconElement).name).toBe('warning-outline');
    for (const part of ['.sign', '.value']) {
      expect(getComputedStyle(find(part)).color).toBe('rgb(138, 75, 0)');
    }
    expect(box('app-choice-row').height).toBe(56);
  });

  it('keeps a long state beside its name on a narrow phone', async () => {
    host.width.set(296);
    host.state.set('nicht erreichbar');
    await render();

    expect(middle('.value')).toBeCloseTo(middle('.words'), 0);
  });

  it('moves the state below at large text, and its arrow stays with it', async () => {
    document.documentElement.style.fontSize = '150%';
    host.state.set('nicht erreichbar');
    host.warn.set(true);
    await render();

    expect(box('.value').top).toBeGreaterThanOrEqual(box('.words').bottom);
    expect(middle('svg')).toBeCloseTo(middle('.value'), 0);
    expect(box('app-choice-row').right - box('svg').right).toBeCloseTo(10, 0);

    host.state.set('an');
    await render();
    expect(middle('.value')).toBeCloseTo(middle('.words'), 0);
  });

  // Only where the text is hyphenated: Chrome on Linux has no German patterns.
  it('hyphenates no word that is not long at large text', async () => {
    document.documentElement.style.fontSize = '200%';
    host.width.set(296);
    await render();

    for (const part of ['.label', '.description', '.value']) {
      const style = getComputedStyle(find(part));
      expect([style.hyphens, style.getPropertyValue('hyphenate-limit-chars')])
        .withContext(part)
        .toEqual(['auto', '16 6 6']);
    }
  });

  it('goes from right to left with the language', async () => {
    host.dir.set('rtl');
    await render();

    expect(box('.sign').left).toBeGreaterThan(box('.words').left);
    expect(box('svg').right).toBeLessThan(box('.value').left);
    expect(getComputedStyle(find('svg')).transform).toBe(
      'matrix(-1, 0, 0, 1, 0, 0)',
    );
  });
});
