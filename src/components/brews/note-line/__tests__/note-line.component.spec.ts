import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { addIcons } from 'ionicons';
import { analyticsOutline, closeOutline } from 'ionicons/icons';

import type { Sentence } from '../../../../interfaces/i18n/sentence';
import {
  NoteAction,
  NoteDestination,
  NoteLineComponent,
} from '../note-line.component';

const AGAIN: NoteAction = {
  press: 'again',
  text: 'Erneut versuchen',
  said: 'Erneut versuchen, Drucksensor',
};
const SAVE: NoteAction = { press: 'save', text: 'Save' };
const UNDO: NoteAction = { press: 'undo', text: 'Rückgängig' };
const CHANGES: NoteAction = {
  press: 'changes',
  text: 'Änderungen',
  opens: 'sheet',
};
const DISCARD: NoteAction = {
  press: 'discard',
  text: 'Discard P1, 37 grams',
  icon: 'close-outline',
};

/** In a card with 334 between its sides, on a page with the tokens and shared classes. */
@Component({
  imports: [NoteLineComponent],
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
  template: `<div class="bq-page" [dir]="dir()" [style.width.px]="width()">
    <app-note-line
      [text]="text()"
      [shorter]="shorter()"
      [more]="more()"
      [tone]="tone()"
      [warn]="warn()"
      [icon]="icon()"
      [opens]="opens()"
      [actions]="actions()"
      [inverted]="inverted()"
      (acted)="pressed.push($event)"
      (opened)="opened = opened + 1"
    />
  </div>`,
})
class HostComponent {
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly width = signal(334);
  public readonly text = signal<Sentence>('Drucksensor nicht verbunden');
  public readonly shorter = signal<readonly Sentence[]>([]);
  public readonly more = signal<Sentence>('');
  public readonly tone = signal<'strong' | 'plain' | 'quiet'>('strong');
  public readonly warn = signal(false);
  public readonly icon = signal('');
  public readonly opens = signal<NoteDestination | undefined>(undefined);
  public readonly inverted = signal(false);
  public readonly actions = signal<readonly NoteAction[]>([]);
  public readonly pressed: string[] = [];
  public opened = 0;
}

describe('NoteLineComponent', () => {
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

  function keys(): HTMLButtonElement[] {
    return [...element().querySelectorAll<HTMLButtonElement>('.keys > button')];
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    addIcons({ analyticsOutline, closeOutline });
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

  it('says one thing strong, and below it quietly what it means', async () => {
    host.text.set(['P1: ', { number: '37,0', unit: 'g' }, ' not saved']);
    host.more.set(['This shot stops at ', { number: '36,0', unit: 'g' }]);
    await render();

    expect(find('.text').textContent.trim()).toBe('P1: 37,0 g not saved');
    expect(getComputedStyle(find('.text')).fontWeight).toBe('600');
    expect(find('.text .bq-figure').textContent.trim()).toBe('37,0 g');
    expect(find('.more').textContent.trim()).toBe('This shot stops at 36,0 g');
    expect(getComputedStyle(find('.more')).fontSize).toBe('13px');
    expect(box('.more').top).toBeGreaterThanOrEqual(box('.text').bottom);
  });

  it('is 48 high, and 44 where it only tells what goes on', async () => {
    host.text.set('Saved');
    for (const actions of [[], [AGAIN], [SAVE, DISCARD]]) {
      host.actions.set(actions);
      await render();
      expect(box('app-note-line').height).toBe(48);
    }

    host.tone.set('quiet');
    await render();
    expect(box('app-note-line').height).toBe(44);
    expect(getComputedStyle(find('.text')).fontWeight).toBe('400');
  });

  it('puts a sign before a warning, in its colour, and hides it from a screen reader', async () => {
    host.warn.set(true);
    await render();

    const sign = find('.sign');
    expect(sign.getAttribute('name')).toBe('warning-outline');
    expect(sign.getAttribute('aria-hidden')).toBe('true');
    expect(getComputedStyle(sign).color).toBe('rgb(138, 75, 0)');
    expect(getComputedStyle(find('.text')).color).toBe('rgb(33, 25, 20)');
  });

  it('sets the sign of a quiet warning at its first line, as large as the text asks for', async () => {
    const middle = (part: Element | Range) => {
      const { top, height } = part.getClientRects()[0];
      return top + height / 2;
    };
    const off = () => {
      const words = document.createRange();
      words.selectNodeContents(find('.text'));
      return Math.abs(middle(words) - middle(find('.sign')));
    };
    host.tone.set('quiet');
    host.warn.set(true);
    await render();
    // One line stands in the middle of its height.
    const line = element().querySelector('app-note-line');
    expect(Math.abs(middle(line) - middle(find('.sign')))).toBeLessThan(1);
    expect(off()).toBeLessThan(1);

    host.text.set('Ein Passwort über http kann abgefangen werden. '.repeat(3));
    await render();
    expect(line.clientHeight).toBeGreaterThan(60);
    expect(off()).toBeLessThan(1);

    document.documentElement.style.fontSize = '200%';
    host.width.set(256);
    await render();
    expect(find('.sign').clientWidth).toBe(40);
    expect(off()).toBeLessThan(1);
    expect(box('.words').left).toBeGreaterThan(box('.sign').right);
  });

  it('puts another sign before what is no warning', async () => {
    host.icon.set('analytics-outline');
    await render();

    expect(find('.sign').getAttribute('name')).toBe('analytics-outline');
    expect(getComputedStyle(find('.sign')).color).toBe('rgb(74, 56, 44)');
  });

  it('tells which of its keys was pressed', async () => {
    host.actions.set([SAVE, DISCARD]);
    await render();

    const [save, discard] = keys();
    expect(save.textContent.trim()).toBe('Save');
    expect(discard.textContent.trim()).toBe('');
    expect(discard.getAttribute('aria-label')).toBe('Discard P1, 37 grams');
    save.click();
    discard.click();
    expect(host.pressed).toEqual(['save', 'discard']);
  });

  it('names a key with what it acts on', async () => {
    host.actions.set([AGAIN]);
    await render();

    expect(keys()[0].getAttribute('aria-label')).toBe(
      'Erneut versuchen, Drucksensor',
    );
  });

  it('keeps a key that cannot be pressed now, with its focus', async () => {
    host.actions.set([AGAIN]);
    await render();
    keys()[0].focus();
    host.actions.set([{ ...AGAIN, isBlocked: true }]);
    await render();
    keys()[0].click();

    expect(host.pressed).toEqual([]);
    expect(keys()[0].getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(keys()[0]);
  });

  it('draws the key it is there for as a pill, others as words', async () => {
    host.actions.set([
      { press: 'take', text: 'Take over', isMain: true },
      SAVE,
    ]);
    await render();

    const [take, save] = keys().map((key) => getComputedStyle(key));
    expect(take.borderTopWidth).toBe('1px');
    expect(take.minHeight).toBe('44px');
    expect(save.borderTopWidth).toBe('0px');
    expect(save.color).toBe('rgb(158, 45, 69)');
  });

  it('opens something by its sentence where that leads on', async () => {
    host.text.set('Method → V60: 3 values new');
    host.opens.set('sheet');
    host.actions.set([{ press: 'undo', text: 'Undo' }]);
    await render();

    const sentence = find('button.words');
    expect(find('.text').textContent.trim()).toBe('Method → V60: 3 values new');
    expect(sentence.getAttribute('aria-haspopup')).toBe('dialog');
    expect(sentence.querySelector('.leads')).not.toBeNull();
    expect(sentence.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    sentence.click();
    expect([host.opened, host.pressed]).toEqual([1, []]);
  });

  describe('with shorter words for less room', () => {
    const TEXTS = [
      ['Bohne ', { sign: '→' }, ' Daterra Sweet Collection: 3 Werte neu'],
      'Daterra Sweet Collection: 3 Werte neu',
      'Bohne: 3 Werte neu',
    ];
    /** What is seen in a line of this width, once it has been measured. */
    const seenAt = async (width: number) => {
      host.width.set(width);
      await render();
      await new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      );
      await render();
      const seen = [...element().querySelectorAll('.text')].filter(
        (text) => text.getClientRects().length > 0,
      );
      expect(seen.length).withContext(`${width} wide`).toBe(1);
      return seen[0].textContent.replace(/\s+/g, ' ').trim();
    };

    beforeEach(() => {
      const [text, ...shorter] = TEXTS;
      host.text.set(text);
      host.shorter.set(shorter);
      host.opens.set('sheet');
      host.actions.set([UNDO]);
    });

    it('has the most words that fit beside its key', async () => {
      const seen: string[] = [];
      for (let width = 500; width > 240; width -= 20) {
        seen.push(await seenAt(width));
        const { scrollWidth, clientWidth } = find('button.words');
        expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
        expect(box('.words').height).toBe(44);
      }

      expect([...new Set(seen)]).toEqual([
        'Bohne → Daterra Sweet Collection: 3 Werte neu',
        'Daterra Sweet Collection: 3 Werte neu',
        'Bohne: 3 Werte neu',
      ]);
      expect(await seenAt(500)).toBe(seen[0]);
    });

    it('breaks the last ones where even these are too long', async () => {
      document.documentElement.style.fontSize = '200%';

      expect(await seenAt(272)).toBe('Bohne: 3 Werte neu');
      const { scrollWidth, clientWidth } = find('button.words');
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    });
  });

  it('keeps the arrow at the last word of its text', async () => {
    host.text.set('Zubereitung: 3 Werte neu');
    host.opens.set('sheet');
    host.width.set(200);
    await render();

    const widths = Array.from({ length: 90 }, (_, at) => 110 + at);
    for (const width of widths) {
      host.width.set(width);
      await render();
      const last = [...find('.text').getClientRects()].at(-1);
      expect(box('.leads').left).toBeLessThanOrEqual(last.right);
      expect(box('.leads').right).toBeLessThanOrEqual(box('.words').right + 1);
    }
  });

  it('leads on with an arrow, and says so of a sheet, but not of a page', async () => {
    host.text.set('On Visualizer');
    host.actions.set([
      CHANGES,
      {
        press: 'view',
        text: 'View',
        said: 'View on Visualizer, opens the browser',
        opens: 'page',
      },
    ]);
    host.opens.set('page');
    await render();

    const [changes, view] = keys();
    const words = find('button.words');
    for (const key of [changes, view, words]) {
      expect(key.querySelector('.leads')).not.toBeNull();
    }
    expect(changes.getAttribute('aria-haspopup')).toBe('dialog');
    expect(view.hasAttribute('aria-haspopup')).toBe(false);
    expect(words.hasAttribute('aria-haspopup')).toBe(false);
    expect(view.getAttribute('aria-label')).toBe(
      'View on Visualizer, opens the browser',
    );
  });

  it('says what it means also where its words are a key', async () => {
    host.text.set('Method → V60: 3 values new');
    host.more.set('Grind size, dose and water');
    host.opens.set('sheet');
    await render();

    const words = find('button.words');
    expect(words.textContent).toContain('Grind size, dose and water');
    expect(box('.more').top).toBeGreaterThanOrEqual(box('.leads').bottom - 1);
    expect(box('.more').left).toBe(box('.text').left);
  });

  it('keeps a key beside the words while both have room, else below at the end', async () => {
    host.warn.set(true);
    host.actions.set([AGAIN]);
    await render();
    expect(box('.keys').top).toBeLessThan(box('.words').bottom);

    host.width.set(240);
    await render();
    expect(box('.keys').top).toBeGreaterThanOrEqual(box('.words').bottom);
    // The word ends at the edge; what can be tapped reaches a little beyond it.
    const { right } = keys()[0].getBoundingClientRect();
    expect(right - box('app-note-line').right).toBeCloseTo(8, 0);
  });

  it('has two keys beside each other, neither over the other', async () => {
    host.text.set('Saved');
    host.actions.set([UNDO, CHANGES]);
    await render();

    const [undo, changes] = keys().map((key) => key.getBoundingClientRect());
    expect(undo.top).toBe(changes.top);
    expect(undo.right).toBeLessThanOrEqual(changes.left);
  });

  it('ends each of two keys at the edge where one goes below the other', async () => {
    document.documentElement.style.fontSize = '200%';
    host.width.set(272);
    host.actions.set([UNDO, CHANGES]);
    await render();

    const [undo, changes] = keys().map((key) => key.getBoundingClientRect());
    expect(changes.top).toBeGreaterThanOrEqual(undo.bottom);
    expect(undo.right).toBe(changes.right);
    expect(undo.right - box('app-note-line').right).toBeCloseTo(8, 0);

    host.text.set('');
    await render();
    const [first, second] = keys().map((key) => key.getBoundingClientRect());
    expect(first.left).toBe(second.left);
    expect(box('app-note-line').left - first.left).toBeCloseTo(8, 0);
  });

  it('stands on the inverted ground of a message, where a line tells its key from the words', async () => {
    const ground = () =>
      getComputedStyle(find('app-note-line')).backgroundColor;
    expect(ground()).toBe('rgba(0, 0, 0, 0)');

    host.text.set(['Saved in ', { number: '10', unit: 's' }]);
    host.actions.set([{ press: 'wait', text: 'Not yet' }]);
    host.inverted.set(true);
    await render();

    expect(ground()).toBe('rgb(33, 25, 20)');
    for (const part of ['.text', '.text small', '.keys button']) {
      expect(getComputedStyle(find(part)).color)
        .withContext(part)
        .toBe('rgb(255, 255, 255)');
    }
    expect(getComputedStyle(keys()[0]).textDecorationLine).toBe('underline');
  });

  it('keeps its sign beside the words at twice the text size, and nothing is wider than the line', async () => {
    document.documentElement.style.fontSize = '200%';
    host.width.set(272);
    host.warn.set(true);
    host.more.set('Schalte den Sensor aus und wieder ein.');
    host.actions.set([AGAIN]);
    await render();

    const middle = ({ top, bottom }: DOMRect) => (top + bottom) / 2;
    expect(middle(box('.sign'))).toBeCloseTo(middle(box('.words')), 0);
    expect(box('.words').right).toBeLessThanOrEqual(
      box('app-note-line').right + 1,
    );
  });

  it('is only a key at its start where there is nothing to say', async () => {
    host.text.set('');
    host.actions.set([{ press: 'upload', text: 'Upload to Visualizer' }]);
    await render();

    expect(element().querySelector('.words')).toBeNull();
    expect(box('.keys').left).toBeCloseTo(box('app-note-line').left, 0);
  });

  it('goes from right to left with the language', async () => {
    host.dir.set('rtl');
    host.warn.set(true);
    host.actions.set([SAVE]);
    await render();

    expect(box('.sign').right).toBeCloseTo(box('app-note-line').right, 0);
    expect(box('.keys').left).toBeLessThan(box('.words').left);
  });
});
