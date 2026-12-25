import { Component, signal, ViewEncapsulation } from '@angular/core';

import { DrawnPart } from '../../../../../test-utils/drawn-part';
import type { Told } from '../../told';
import { EarlierGrindsComponent } from '../earlier-grinds.component';
import type { EarlierGrinds } from '../grind-view';
import { NONE, NUMBER } from './example-grinds';

/** What the row leaves between its number and the two keys on a phone of 390. */
const PLACE = 159;

const OF_OTHER: EarlierGrinds = { last: [], isOfOtherBean: true };

function last(...texts: string[]): EarlierGrinds {
  return {
    last: texts.map((text) => ({ text, said: `${text} Klicks`, stored: text })),
    isOfOtherBean: false,
  };
}

@Component({
  imports: [EarlierGrindsComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  // It goes by the width of the row, of which it has a part.
  styles: `
    .row {
      container-type: inline-size;
    }
    .page {
      display: grid;
    }
  `,
  template: `<div class="row bq-on-head" [style.width.px]="rowWidth()">
    <div class="page" [style.width.px]="width()" [dir]="dir()">
      <app-earlier-grinds
        [grinds]="grinds()"
        [inWords]="inWords()"
        (told)="told.push($event)"
      />
    </div>
  </div>`,
})
class HostComponent {
  public readonly rowWidth = signal(358);
  public readonly width = signal(PLACE);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly grinds = signal<EarlierGrinds>(NUMBER);
  public readonly inWords = signal(false);
  public readonly told: Told[] = [];
}

describe('EarlierGrindsComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  const isSeen = (part: Element) => part.getClientRects().length > 0;
  const keys = () => page.all<HTMLButtonElement>('button').filter(isSeen);
  /** What is there of a key, without the words that have given way to shorter ones. */
  const wordsOf = (key: Element, parts: string) =>
    [...key.querySelectorAll(parts)]
      .filter((part) => part.children.length === 0 && isSeen(part))
      .map(({ textContent }) => textContent.trim())
      .join('');
  const said = () =>
    keys().map((key) => key.ariaLabel ?? wordsOf(key, '*:not(ion-icon)'));
  const seen = () => keys().map((key) => wordsOf(key, '.text, .text *'));
  const texts = () =>
    page
      .all('.text')
      .filter(isSeen)
      .map((text) => page.place(text));

  async function show(grinds: EarlierGrinds, width = PLACE): Promise<void> {
    page.host.grinds.set(grinds);
    page.host.width.set(width);
    await page.drawn();
    // It measures itself again once it was laid out with another width.
    for (let frame = 0; frame < 2; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  }

  it('name what was used last, the word leads to all of them and each to itself', () => {
    expect(seen()).toEqual(['zuletzt', '14', '16']);
    expect(said()).toEqual([
      'zuletzt, Mahlgrade mit dieser Bohne ansehen',
      'Mahlgrad 14 übernehmen',
      'Mahlgrad 16 übernehmen',
    ]);
    const [word, first, second] = keys();
    expect(word.getAttribute('aria-haspopup')).toBe('dialog');

    word.click();
    second.click();
    first.click();
    const take = { do: 'take', field: 'grind_size', from: 'last' } as const;
    expect(page.host.told).toEqual([
      { do: 'open', sheet: 'grindHistory' },
      { ...take, text: '16' },
      { ...take, text: '14' },
    ]);
  });

  it('hand on what is stored, and say what it is counted in', async () => {
    await show({
      last: [{ text: '14,5', said: '14,5 Klicks', stored: '14.5' }],
      isOfOtherBean: false,
    });
    expect(said()[1]).toBe('Mahlgrad 14,5 Klicks übernehmen');
    keys()[1].click();
    expect(page.host.told).toEqual([
      { do: 'take', field: 'grind_size', from: 'last', text: '14.5' },
    ]);
  });

  it('say that the one that is set comes from another bean, which leads there as well', async () => {
    await show(OF_OTHER);
    expect(seen()).toEqual(['von anderer Bohne']);
    expect(said()).toEqual([
      'von anderer Bohne, Mahlgrade mit dieser Bohne ansehen',
    ]);
    keys()[0].click();
    expect(page.host.told).toEqual([{ do: 'open', sheet: 'grindHistory' }]);

    await show(OF_OTHER, 110);
    expect(said()).toEqual([
      'andere Bohne, Mahlgrade mit dieser Bohne ansehen',
    ]);
  });

  it('are digits as those of the plate, underlined as all that can be tapped there', () => {
    const style = getComputedStyle(page.all('.text')[1]);
    expect(style.fontSize).toBe('20px');
    expect(style.fontFamily).toContain('BQ Digits');
    expect(style.textDecorationLine).toBe('underline');
    expect(style.textDecorationColor).toBe('rgb(165, 141, 121)');
  });

  describe('beside each other', () => {
    it('have 44 by 44 each without a gap, as far as 22 lie between two numbers', async () => {
      for (const grinds of [
        NUMBER,
        NONE,
        last('7'),
        last('7', '8'),
        last('7', '8', '9'),
        last('1.2.3', '1.2.4'),
        OF_OTHER,
      ]) {
        await show(grinds, 260);
        const places = keys().map((key) => page.place(key));
        const context = seen().join(' ');
        expect(places.length)
          .withContext(context)
          .toBe(grinds.last.length + 1);
        for (const [at, { from, to, top, bottom }] of places.entries()) {
          expect(to - from)
            .withContext(context)
            .toBeGreaterThanOrEqual(44);
          expect(bottom - top)
            .withContext(context)
            .toBe(44);
          expect(from)
            .withContext(context)
            .toBeCloseTo(places[at - 1]?.to ?? from, 0);
        }
        // A key in the middle of three can need more for its 44.
        const [, ...numbers] = texts();
        for (const [at, { from }] of numbers.entries()) {
          const gap = from - (numbers[at - 1]?.to ?? from - 22);
          expect(gap).withContext(context).toBeGreaterThanOrEqual(21.9);
          expect(gap).withContext(context).toBeLessThanOrEqual(34);
        }
      }
    });

    it('leave out what finds no room, the oldest first, and never cut one', async () => {
      const fit = async (width: number) => {
        await show(NONE, width);
        const ends = texts().map(({ to }) => to);
        expect(Math.max(...ends)).toBeLessThanOrEqual(width);
        return seen().slice(1);
      };
      expect(await fit(220)).toEqual(['14,5', '14', '16']);
      expect(await fit(160)).toEqual(['14,5', '14']);
      expect(await fit(120)).toEqual(['14,5']);
      // The word still leads to all of them.
      expect(await fit(80)).toEqual([]);
      expect(await fit(220)).toEqual(['14,5', '14', '16']);
    });

    it('leave out a sentence that somebody has written instead of a number', async () => {
      await show(last('zwischen 3 und 4, eher Richtung 3', '22'));
      expect(seen()).toEqual(['zuletzt']);
    });

    it('underline the word instead of an arrow where the phone is narrow', async () => {
      const line = () =>
        getComputedStyle(page.find('.text')).textDecorationLine;
      expect(isSeen(page.find('ion-icon'))).toBeTrue();
      expect(line()).toBe('none');

      page.host.rowWidth.set(343);
      await page.drawn();
      expect(isSeen(page.find('ion-icon'))).toBeFalse();
      expect(line()).toBe('underline');
    });

    it('turn round from right to left', async () => {
      page.host.dir.set('rtl');
      await page.drawn();
      const [word, first, second] = texts();
      expect(word.from).toBe(0);
      expect(first.from).toBeGreaterThan(word.to);
      expect(second.from).toBeGreaterThan(first.to);
    });
  });

  it('are as many at large text as one line holds, each to be touched', async () => {
    page.host.rowWidth.set(296);
    await page.resize(296, 200);
    await show(NONE, 296);

    expect(seen()).toEqual(['zuletzt', '14,5', '14']);
    for (const { from, to } of texts()) {
      expect(from).toBeGreaterThanOrEqual(0);
      expect(to).toBeLessThanOrEqual(296);
    }
    for (const key of keys()) {
      expect(key.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  });

  it('are a line of words below one that is a sentence', async () => {
    page.host.inWords.set(true);
    const sentence = 'zwischen 3 und 4, eher Richtung 3';
    await show(last(sentence, 'etwas unter 4'), 300);

    expect(seen()).toEqual(['zuletzt', sentence, 'etwas unter 4']);
    expect(getComputedStyle(page.all('.text')[1]).fontFamily).not.toContain(
      'BQ Digits',
    );
    for (const { from, to } of texts()) {
      expect(from).toBeGreaterThanOrEqual(0);
      expect(to).toBeLessThanOrEqual(300);
    }
    // The first one follows the word, each further one begins a line of its own without a dot.
    const [word, first, second] = texts();
    expect(first.top).toBe(word.top);
    expect([second.from, second.top > first.bottom]).toEqual([0, true]);
    for (const text of page.all('.earlier, .earlier .text')) {
      for (const at of ['::before', '::after']) {
        expect(getComputedStyle(text, at).content).toBe('none');
      }
    }
    keys()[1].click();
    expect(page.host.told).toEqual([
      { do: 'take', field: 'grind_size', from: 'last', text: sentence },
    ]);
  });
});
