import { Component, signal, ViewEncapsulation } from '@angular/core';

import type { ShotRow } from '../../../../stores/baristamode/barista-view-rules';
import { ShotsTodayComponent } from '../shots-today.component';
import { ROWS } from './example-day';
import { PartOnPage, wordsOf } from './part-on-page';

@Component({
  imports: [ShotsTodayComponent],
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
    <app-shots-today [shots]="shots()" (opened)="told.push($event)" />
  </div>`,
})
class HostComponent {
  /** What a phone of 390 leaves between its edges. */
  public readonly width = signal(358);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly shots = signal(ROWS);
  public readonly told: string[] = [];
}

describe('ShotsTodayComponent', () => {
  let page: PartOnPage<HostComponent>;

  beforeEach(async () => {
    page = new PartOnPage();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  const keys = () => page.all('button');
  const heading = () => page.find('h2');

  it('counts the shots of today in its heading', async () => {
    expect(wordsOf(heading())).toBe('Heute 3 Shots');
    page.host.shots.set(ROWS.slice(0, 1));
    await page.drawn();
    expect(wordsOf(heading())).toBe('Heute 1 Shot');
  });

  it('says that there is none yet, without a card', async () => {
    page.host.shots.set([]);
    await page.drawn();
    expect(wordsOf(heading())).toBe('Heute noch kein Shot');
    expect(page.find('ul')).toBeNull();
  });

  it('has a row for each, the newest first: time, program, weight, how far it was off, duration', () => {
    expect(keys().map(wordsOf)).toEqual([
      '08:12 P1 36,4 g +0,4 0:29',
      '07:58 P1 35,8 g \u22120,2 0:27',
      '07:41 P2 40,3 g +0,3 0:31',
    ]);
  });

  it('is a list named by its heading, whose rows open something', () => {
    const list = page.find('ul');
    expect(list.getAttribute('role')).toBe('list');
    expect(list.getAttribute('aria-labelledby')).toBe(heading().id);
    expect(page.all('li').length).toBe(3);
    expect(keys().map((key) => key.getAttribute('aria-haspopup'))).toEqual(
      ROWS.map(() => 'dialog'),
    );
    expect(keys()[1].getAttribute('aria-label')).toBe(
      '07:58, Programm 1, 35,8 Gramm, 0,2 Gramm unter dem Ziel, 27 Sekunden, Graph anzeigen',
    );
  });

  it('tells whose graph is to open', () => {
    keys()[2].click();
    expect(page.host.told).toEqual([ROWS[2].uuid]);
  });

  describe('for a shot that nobody has weighed', () => {
    beforeEach(async () => {
      const [first, ...others] = ROWS;
      const notWeighed: ShotRow = {
        ...first,
        grams: undefined,
        miss: undefined,
      };
      page.host.shots.set([notWeighed, ...others]);
      await page.drawn();
    });

    it('has a dash instead of its weight', () => {
      expect(wordsOf(keys()[0])).toBe('08:12 P1 – 0:29');
    });

    it('keeps the others in their columns', () => {
      const [first, second] = page
        .all('.duration')
        .map((part) => page.place(part));
      expect(first.to).toBe(second.to);
    });
  });

  it('puts what belongs together below each other, whatever its width', async () => {
    const [first, second, third] = ROWS;
    page.host.shots.set([
      { ...first, grams: 24, miss: -12 },
      { ...second, grams: 112.4, seconds: 632 },
      third,
    ]);
    for (const [width, textSize] of [
      [358, 100],
      [296, 100],
      [336, 130],
      [388, 150],
      [976, 100],
      [976, 200],
    ]) {
      await page.resize(width, textSize);
      const starts = (selector: string) =>
        page.all(selector).map((part) => page.place(part).from);
      const ends = (selector: string) =>
        page.all(selector).map((part) => page.place(part).to);
      const name = `${width}, ${textSize} %`;
      expect(new Set(starts('.grams')).size)
        .withContext(name)
        .toBe(1);
      const isWide = width === 976;
      const sides = isWide ? starts : ends;
      expect(new Set(sides('.miss')).size)
        .withContext(name)
        .toBe(1);
      expect(new Set(sides('.duration')).size)
        .withContext(name)
        .toBe(1);
      expect(page.fits()).withContext(name).toBeTrue();
    }
  });

  it('is in one line on a phone, in rows of 52', async () => {
    for (const width of [358, 328, 296]) {
      await page.resize(width);
      const heights = keys().map((key) => {
        const { top, bottom } = page.place(key);
        return bottom - top;
      });
      expect(heights).toEqual([52, 52, 52]);
      expect(page.fits()).toBeTrue();
    }
  });

  it('takes a second line at large text, and its sign never one of its own', async () => {
    for (const [width, textSize] of [
      [296, 130],
      [366, 200],
      [296, 200],
    ]) {
      await page.resize(width, textSize);
      const [time, duration] = ['.time', '.duration'].map((selector) =>
        page.place(page.find(selector)),
      );
      expect(duration.top).toBeGreaterThanOrEqual(time.bottom);
      const row = page.place(keys()[0]);
      const sign = page.place(page.find('ion-icon'));
      expect(sign.to).toBeLessThanOrEqual(row.to);
      expect(row.to - sign.to).toBeLessThan(13);
      const middle = (row.top + row.bottom) / 2;
      expect((sign.top + sign.bottom) / 2).toBeCloseTo(middle, -1);
      expect(page.fits()).withContext(`${width}, ${textSize} %`).toBeTrue();
    }
  });

  it('sets the program on the line of the digits beside it, at each text size', async () => {
    for (const [width, textSize] of [
      [358, 100],
      [336, 130],
      [366, 200],
      [976, 200],
    ]) {
      await page.resize(width, textSize);
      const [time, ...others] = ['.time', '.program', '.grams', '.miss'].map(
        (selector) => page.baseline(page.find(selector)),
      );
      for (const other of others) {
        expect(other).withContext(`${width}, ${textSize} %`).toBeCloseTo(time);
      }
    }
  });

  it('stands on a tablet below the four programs of the head', async () => {
    await page.resize(976);
    const starts = ['.time', '.program', '.grams', '.miss', '.duration'].map(
      (selector) => page.place(page.find(selector)).from,
    );
    // There a program begins 20 behind the line before it.
    expect(starts).toEqual([12, 74, 265, 509, 753]);
  });

  it('stands from right to left as from left to right, mirrored', async () => {
    const places = () =>
      ['.time', '.program', '.grams', '.miss', '.duration', 'ion-icon'].map(
        (selector) => {
          const { from, to } = page.place(page.find(selector));
          return `${selector} ${from} to ${to}`;
        },
      );
    for (const [width, textSize] of [
      [358, 100],
      [976, 100],
      [296, 130],
      [366, 200],
    ]) {
      await page.resize(width, textSize);
      const drawn: string[][] = [];
      for (const dir of ['ltr', 'rtl'] as const) {
        page.host.dir.set(dir);
        await page.drawn();
        drawn.push(places());
      }
      const [fromLeft, fromRight] = drawn;
      expect(fromRight)
        .withContext(`${width}, ${textSize} %`)
        .toEqual(fromLeft);
    }
  });

  it('is turned round from right to left, its numbers are not', async () => {
    page.host.dir.set('rtl');
    await page.drawn();
    const [time, grams, duration, sign] = [
      '.time',
      '.grams',
      '.duration',
      'ion-icon',
    ].map((selector) => page.place(page.find(selector)));
    expect(page.place(page.find('.count')).from).toBeGreaterThan(40);
    expect(time.from).toBe(12);
    expect(grams.from).toBeGreaterThan(time.to);
    expect(duration.from).toBeGreaterThan(grams.to);
    expect(sign.from).toBeGreaterThanOrEqual(duration.to);
    const unit = page.find('.grams small').getBoundingClientRect();
    expect(unit.right).toBeCloseTo(
      page.find('.grams').getBoundingClientRect().right,
      0,
    );
  });

  it('keeps the focus on its row when another shot comes in above it', async () => {
    const [newest, ...others] = ROWS;
    page.host.shots.set(others);
    await page.drawn();
    keys()[0].focus();
    page.host.shots.set([newest, ...others]);
    await page.drawn();
    expect(document.activeElement).toBe(keys()[1]);
  });

  it('follows the language of the app', async () => {
    await page.speak('en');
    expect(wordsOf(heading())).toBe('Today 3 shots');
    expect(wordsOf(keys()[0])).toBe('08:12 P1 36.4 g +0.4 0:29');
  });
});
