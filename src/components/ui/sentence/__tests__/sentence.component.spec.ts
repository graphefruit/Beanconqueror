import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import type {
  Sentence,
  SentencePart,
} from '../../../../interfaces/i18n/sentence';
import { SentenceComponent } from '../sentence.component';

/** In a quiet line of 13, as low as in a row, with the tokens and shared classes of the app. */
@Component({
  imports: [SentenceComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  // The class of the app (app.scss), which tests do not load.
  styles: '.visually-hidden { position: absolute; }',
  template: `<p
    style="margin: 0; color: rgb(74, 56, 44); font: 13px/1.3 var(--bq-font-family-brand)"
    [dir]="dir()"
    [style.width]="width()"
  >
    <app-sentence [text]="text()" />
  </p>`,
})
class HostComponent {
  public readonly text = signal<Sentence>('');
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly width = signal('max-content');
}

describe('SentenceComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function box(selector: string, at = 0): DOMRect {
    return element().querySelectorAll(selector)[at].getBoundingClientRect();
  }

  async function show(text: Sentence): Promise<void> {
    host.text.set(text);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(element());
  });

  afterEach(() => element().remove());

  it('shows a plain text as it is', async () => {
    await show('The programme runs through');

    expect(element().textContent.trim()).toBe('The programme runs through');
    expect(element().querySelector('.bq-figure')).toBeNull();
  });

  it('sets a number in the digits of values, its unit small behind it', async () => {
    await show(['The app stops at ', { number: '36', unit: 'g' }]);

    expect(element().textContent.trim()).toBe('The app stops at 36 g');
    const figure = element().querySelector('.bq-figure');
    const { fontFamily, fontSize } = getComputedStyle(figure);
    expect(fontFamily).toContain('BQ Digits');
    expect(parseFloat(fontSize)).toBeCloseTo(13 * 1.0625, 1);
    const unit = figure.querySelector('small');
    expect(unit.textContent.trim()).toBe('g');
    expect(getComputedStyle(unit).fontSize).toBe('13px');
  });

  it('shows a number without a unit alone', async () => {
    await show(['Saves in ', { number: '10', unit: '' }, ' s']);

    expect(element().textContent.trim()).toBe('Saves in 10 s');
    expect(element().querySelector('small')).toBeNull();
  });

  it('makes no line higher for a number in it', async () => {
    await show('The programme runs through');
    const { height } = box('p');
    await show(['The app stops at ', { number: '36', unit: 'g' }]);

    expect(box('p').height).toBe(height);
  });

  it('sets strong words apart', async () => {
    await show([{ strong: 'Not in reach.' }, ' Is it on?']);

    const strong = element().querySelector('b');
    expect(strong.textContent).toBe('Not in reach.');
    expect(getComputedStyle(strong).fontWeight).toBe('600');
  });

  it('shows a sign that nobody has to hear', async () => {
    await show(['Bean ', { sign: '→' }, ' Kiambu AA']);

    expect(element().textContent).toContain('Bean → Kiambu AA');
    expect(element().querySelector('[aria-hidden]').textContent).toBe('→');
  });

  it('keeps its words and its number in the order they are read, on a page from right to left', async () => {
    host.dir.set('rtl');
    const figure: SentencePart = { number: '36', unit: 'g' };
    // Not translated yet, so it stands in English there.
    await show(['The app stops at ', figure]);
    expect(box('.bq-figure').left).toBeGreaterThan(box('span span').left);
    expect(box('small').left).toBeGreaterThan(box('.bq-figure').left);

    await show(['\u064A\u062A\u0648\u0642\u0641 \u0639\u0646\u062F ', figure]);
    expect(box('.bq-figure').right).toBeLessThan(box('span span').right);
    expect(box('small').left).toBeGreaterThan(box('.bq-figure').left);
  });

  describe('with dots between its parts', () => {
    const TEXT = 'Control · Slot 12 · Gentle & Sweet';

    it('shows a dot in the space between them, for which a screen reader hears a comma', async () => {
      await show(TEXT);

      expect(element().textContent.trim()).toBe(
        'Control, Slot 12, Gentle & Sweet',
      );
      expect(box('.bq-dot').width).toBeGreaterThan(8);
      expect(
        getComputedStyle(element().querySelector('.bq-dot')).backgroundImage,
      ).toContain('radial-gradient');
    });

    it('makes no line higher for a dot', async () => {
      await show('Control');
      const { height } = box('p');
      await show('Control · Slot 12');

      expect(box('p').height).toBe(height);
    });

    it('breaks the line between two parts and leaves no dot there', async () => {
      await show(TEXT);
      // Room for the first word of the last part, too, but not for all of it.
      const room = box('.part', 1).right - box('.part').left + 60;
      host.width.set(`${room}px`);
      await show(TEXT);

      expect(box('.part', 1).top).toBe(box('.part').top);
      expect(box('.part', 2).top).toBeGreaterThan(box('.part').top);
      expect(box('.part', 2).left).toBeCloseTo(box('p').left, 0);
      expect(box('.bq-dot').width).toBeGreaterThan(8);
      expect(box('.bq-dot', 1).width).toBe(0);
    });

    it('breaks inside of a part only where that alone is wider than the line', async () => {
      host.width.set('60px');
      await show('P1 · A profile with a long name');

      expect(box('.part', 1).width).toBeLessThanOrEqual(60);
      expect(box('.part', 1).height).toBeGreaterThan(box('.part').height);
    });

    it('goes from right to left with the language', async () => {
      host.dir.set('rtl');
      await show(TEXT);

      expect(box('.part', 1).right).toBeLessThan(box('.part').left);
    });

    it('tells the numbers of a part apart as well', async () => {
      await show([
        { number: '24', unit: 'clicks' },
        ' · ',
        { number: '15', unit: 'g' },
      ]);

      expect(element().querySelectorAll('.part').length).toBe(2);
      expect(element().querySelectorAll('.part .bq-figure').length).toBe(2);
      expect(element().textContent.trim()).toBe('24 clicks, 15 g');
    });
  });
});
