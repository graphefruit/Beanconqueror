import { Component, signal, ViewEncapsulation } from '@angular/core';

import type { StopEntry } from '../../../../stores/preparations/machine-rules';
import { ProgramCellsComponent } from '../program-cells.component';
import { CELLS } from './example-day';
import { PartOnPage, wordsOf } from './part-on-page';

@Component({
  imports: [ProgramCellsComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  styles: `
    /* As the body of the app. */
    .page {
      font-family: Inter;
      line-height: 1.4;
    }
  `,
  template: `<div class="page" [style.width.px]="width()" [dir]="dir()">
    <app-program-cells
      [class.bq-on-head]="size() === 'large'"
      [cells]="cells()"
      [size]="size()"
      [weighs]="weighs()"
      (opened)="told.push($event)"
    />
  </div>`,
})
class HostComponent {
  /** What a phone of 390 leaves between its edges. */
  public readonly width = signal(358);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly cells = signal(CELLS);
  public readonly size = signal<'large' | 'small'>('large');
  public readonly weighs = signal(true);
  public readonly told: StopEntry[] = [];
}

describe('ProgramCellsComponent', () => {
  let page: PartOnPage<HostComponent>;

  beforeEach(async () => {
    page = new PartOnPage();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  const keys = () => page.all('button');
  const colorOf = (selector: string) =>
    getComputedStyle(page.find(selector)).color;

  describe('large, on the head of the page', () => {
    it('shows of each program its target, its last hit and its lag', () => {
      expect(keys().map(wordsOf)).toEqual([
        'P1 zuletzt +0,4 36,0 g Nachlauf 0,80 s',
        'P2 zuletzt +0,3 40,0 g Nachlauf lernt noch',
        'P3 12. Dez. +1,1 32,0 g Nachlauf schwankt',
        'M Manuell aus',
      ]);
    });

    it('sets apart that a lag is still learning or varies, not only by colour', () => {
      const [settled, learning, varying] = page
        .all('.state')
        .map((state) => getComputedStyle(state));
      expect(settled.fontWeight).toBe('400');
      expect(settled.color).toBe(colorOf('.lag'));
      for (const state of [learning, varying]) {
        expect(state.fontWeight).toBe('600');
        expect(state.color).toBe(colorOf('.target'));
      }
    });

    it('leaves out what a scale would tell while none is there, and steps back', async () => {
      const said = colorOf('.target');
      page.host.weighs.set(false);
      await page.drawn();
      expect(keys().map(wordsOf)).toEqual([
        'P1 36,0 g',
        'P2 40,0 g',
        'P3 32,0 g',
        'M Manuell aus',
      ]);
      expect(colorOf('.target')).toBe(colorOf('.top'));
      expect(colorOf('.target')).not.toBe(said);
    });

    it('stands two by two on a phone, from the start of the page to its end', async () => {
      for (const [width, textSize] of [
        [358, 100],
        [328, 100],
        [296, 100],
        [336, 130],
        [388, 150],
      ]) {
        const name = `${width}, ${textSize} %`;
        await page.resize(width, textSize);
        expect(page.lines('.name'))
          .withContext(name)
          .toEqual(['P1 | P2', 'P3 | M']);
        expect(page.place(keys()[0]).from).toBe(0);
        expect(page.place(keys()[1]).to).toBe(width);
        expect(page.fits()).withContext(name).toBeTrue();
      }
    });

    it('stands in one line on a tablet, but for the largest text', async () => {
      for (const [width, textSize, lines] of [
        [852, 100, 1],
        [976, 100, 1],
        [976, 130, 1],
        [976, 200, 2],
      ]) {
        const name = `${width}, ${textSize} %`;
        await page.resize(width, textSize);
        expect(page.lines('.name'))
          .withContext(name)
          .toEqual(lines === 1 ? ['P1 | P2 | P3 | M'] : ['P1 | P2', 'P3 | M']);
        expect(page.fits()).withContext(name).toBeTrue();
      }
    });

    it('stands one below the other at large text, with the whole width for each', async () => {
      for (const [width, textSize] of [
        [366, 150],
        [366, 200],
        [296, 130],
        [296, 200],
      ]) {
        const name = `${width}, ${textSize} %`;
        await page.resize(width, textSize);
        expect(page.lines('.name'))
          .withContext(name)
          .toEqual(['P1', 'P2', 'P3', 'M']);
        expect(page.place(keys()[0])).toEqual(
          jasmine.objectContaining({ from: 0, to: width }),
        );
        expect(page.fits()).withContext(name).toBeTrue();
      }
    });

    it('keeps the numbers of a line on one height where only one day needs a line of its own', async () => {
      page.today.set(new Date(2027, 0, 2).getTime());
      await page.resize(296);
      const [, , third, fourth] = keys();
      const [target, off] = [third, fourth].map((key) =>
        page.place(key.querySelector('.target')),
      );
      // The day with its year stands below the name.
      const [name, last] = [
        third.querySelector('.name'),
        third.querySelector('.last'),
      ];
      expect(page.place(last).top).toBeGreaterThan(page.place(name).top + 10);
      expect(target.top).toBe(off.top);
      expect(page.fits()).toBeTrue();
    });

    it('has room for a target of three digits', async () => {
      const [first, ...others] = CELLS;
      const stop = { ...first.stop, weight: 112.5 };
      page.host.cells.set([{ ...first, stop }, ...others]);
      for (const [width, textSize] of [
        [296, 100],
        [358, 130],
        [852, 100],
      ]) {
        await page.resize(width, textSize);
        const [target, key] = [page.find('.target'), keys()[0]].map((part) =>
          page.place(part),
        );
        expect(target.to).withContext(`${width}`).toBeLessThanOrEqual(key.to);
      }
    });

    it('is turned round from right to left, its numbers are not', async () => {
      page.host.dir.set('rtl');
      await page.drawn();
      expect(page.lines('.name')).toEqual(['P1 | P2', 'P3 | M']);
      const target = page.find('.target');
      const unit = target.querySelector('small');
      expect(page.place(target).from).toBe(0);
      expect(unit.getBoundingClientRect().right).toBeCloseTo(
        target.getBoundingClientRect().right,
        0,
      );
    });
  });

  describe('small, below a shot', () => {
    beforeEach(async () => {
      page.host.size.set('small');
      await page.drawn();
    });

    it('shows the targets alone', () => {
      expect(keys().map(wordsOf)).toEqual([
        'P1 36,0 g',
        'P2 40,0 g',
        'P3 32,0 g',
        'M aus',
      ]);
    });

    it('stands in one line, and two by two at large text', async () => {
      for (const [width, textSize, lines] of [
        [976, 100, 1],
        [358, 100, 1],
        [328, 100, 1],
        [296, 100, 1],
        [336, 130, 1],
        [366, 150, 2],
        [296, 200, 2],
      ]) {
        const name = `${width}, ${textSize} %`;
        await page.resize(width, textSize);
        expect(page.lines('.name'))
          .withContext(name)
          .toEqual(lines === 1 ? ['P1 | P2 | P3 | M'] : ['P1 | P2', 'P3 | M']);
        expect(page.fits()).withContext(name).toBeTrue();
      }
    });

    it('has keys that are high enough for a finger, at small text as well', async () => {
      await page.resize(358, 85);
      const heights = keys().map((key) => {
        const { top, bottom } = page.place(key);
        return bottom - top;
      });
      expect(heights).toEqual([48, 48, 48, 48]);
    });
  });

  for (const size of ['large', 'small'] as const) {
    it(`is a group of keys under its heading, ${size}`, async () => {
      page.host.size.set(size);
      await page.drawn();
      const heading = page.find('h2');
      expect(wordsOf(heading)).toBe('Stopp bei Gewicht');
      expect(page.find('[role=group]').getAttribute('aria-labelledby')).toBe(
        heading.id,
      );
      expect(keys().map((key) => key.getAttribute('aria-haspopup'))).toEqual(
        CELLS.map(() => 'dialog'),
      );
    });

    it(`says as much of a program as it can show of it, ${size}`, async () => {
      page.host.size.set(size);
      await page.drawn();
      expect(keys().map((key) => key.getAttribute('aria-label'))).toEqual([
        'P1, Programm 1, Stopp bei 36,0 Gramm, letzter Shot: 0,4 Gramm über dem Ziel, Nachlauf 0,80 Sekunden, eingespielt',
        'P2, Programm 2, Stopp bei 40,0 Gramm, letzter Shot: 0,3 Gramm über dem Ziel, Nachlauf 0,95 Sekunden, lernt noch',
        'P3, Programm 3, Stopp bei 32,0 Gramm, letzter Shot am 12.\u00a0Dezember: 1,1 Gramm über dem Ziel, Nachlauf 0,90 Sekunden, schwankt',
        'M, Manuell, Stopp bei Gewicht: aus',
      ]);
    });
  }

  it('tells of which program the sheet is to open', () => {
    keys()[1].click();
    keys()[3].click();
    expect(page.host.told).toEqual([CELLS[1].stop, CELLS[3].stop]);
  });

  it('keeps the focus on its key when the target has changed', async () => {
    const [first, ...others] = CELLS;
    keys()[0].focus();
    page.host.cells.set([
      { ...first, stop: { ...first.stop, weight: 37 } },
      ...others,
    ]);
    await page.drawn();
    expect(wordsOf(keys()[0])).toContain('37,0 g');
    expect(document.activeElement).toBe(keys()[0]);
  });

  it('follows the language of the app', async () => {
    await page.speak('en');
    expect(wordsOf(page.find('h2'))).toBe('Stop at weight');
    expect(keys().map(wordsOf)).toEqual([
      'P1 last +0.4 36.0 g Lag 0.80 s',
      'P2 last +0.3 40.0 g Lag still learning',
      'P3 Dec 12 +1.1 32.0 g Lag unstable',
      'M Manual off',
    ]);
  });
});
