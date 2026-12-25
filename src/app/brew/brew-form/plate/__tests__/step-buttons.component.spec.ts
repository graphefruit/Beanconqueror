import { Component, signal, ViewEncapsulation } from '@angular/core';

import { DrawnPart } from '../../../../../test-utils/drawn-part';
import { advance, useFakeClock } from '../../../../../test-utils/fake-clock';
import { buttonName } from '../../../../../test-utils/tap';
import { StepButtonsComponent } from '../step-buttons.component';

/** What a phone of 390 leaves between its edges. */
const PHONE = 358;

@Component({
  imports: [StepButtonsComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  // Its place says how much room there is, as the row of the grind size does.
  styles:
    '.page { container-type: inline-size; display: grid; justify-items: end; }',
  template: `<div
    class="page bq-on-head"
    [style.width.px]="width()"
    [dir]="dir()"
  >
    <app-step-buttons
      [finer]="finer()"
      [coarser]="coarser()"
      (stepped)="steps.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(PHONE);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly finer = signal<string | undefined>('14');
  public readonly coarser = signal<string | undefined>('15');
  public readonly steps: number[] = [];
}

describe('StepButtonsComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  const keys = () => page.all<HTMLButtonElement>('button');
  const rings = () => page.all('.ring').map((ring) => page.place(ring));

  it('are two circles, each over its word, that end at the edge of the page', () => {
    const [finer, coarser] = rings();
    const words = page.all('.word').map((word) => page.place(word));

    expect([finer, coarser].map(({ from, to }) => to - from)).toEqual([44, 44]);
    expect(coarser.to).toBe(PHONE);
    expect(coarser.from - finer.to).toBe(10);
    expect(page.all('.word').map(({ textContent }) => textContent)).toEqual([
      'feiner',
      'gröber',
    ]);
    words.forEach((word, at) => {
      const ring = rings()[at];
      expect(word.top - ring.bottom).toBeCloseTo(1, 0);
      expect(word.from + word.to).toBeCloseTo(ring.from + ring.to, 0);
    });
  });

  it('say where they lead, and tell a step that way', () => {
    expect(keys().map(buttonName)).toEqual([
      'Feiner, auf 14',
      'Gröber, auf 15',
    ]);
    for (const key of keys()) {
      key.click();
    }
    expect(page.host.steps).toEqual([-1, 1]);
  });

  it('stay at the end of the scale, where one of them leads nowhere', async () => {
    const [finer, coarser] = keys();
    finer.focus();
    page.host.finer.set(undefined);
    await page.drawn();

    expect(keys()).toEqual([finer, coarser]);
    expect(document.activeElement).toBe(finer);
    expect([finer.ariaDisabled, coarser.ariaDisabled]).toEqual([
      'true',
      'false',
    ]);
    expect(buttonName(finer)).toBe('feiner');
    expect(Number(getComputedStyle(finer).opacity)).toBeLessThan(0.5);

    finer.click();
    expect(page.host.steps).toEqual([]);
  });

  it('are each touched on 44 by 44 and more, and end at the edge, whatever the width and the text', async () => {
    for (const [width, textSize] of [
      [PHONE, 100],
      [328, 100],
      [296, 100],
      [366, 130],
      [296, 200],
    ] as const) {
      await page.resize(width, textSize);
      for (const key of keys()) {
        const { from, to, top, bottom } = page.place(key);
        const [x, y] = [(from + to) / 2, (top + bottom) / 2];
        for (const [right, down] of [
          [-21.5, -21.5],
          [21.5, -21.5],
          [-21.5, 21.5],
          [21.5, 21.5],
        ]) {
          expect(key.contains(page.at(x + right, y + down)))
            .withContext(`${width}, ${textSize} %`)
            .toBeTrue();
        }
      }
      expect(page.place(keys()[1]).to).toBe(width);
      expect(keys()[0].getBoundingClientRect().height).toBeGreaterThan(44);
    }
  });

  it('are smaller on a phone under 360', async () => {
    await page.resize(296);
    expect(rings().map(({ from, to }) => to - from)).toEqual([38, 38]);
  });

  it('turn round from right to left', async () => {
    page.host.dir.set('rtl');
    await page.drawn();
    const [finer, coarser] = rings();
    expect(finer.from).toBeLessThan(coarser.from);
    expect(coarser.to).toBe(PHONE);
  });

  it('end at the edge with a word as well that is wider than its circle', async () => {
    await page.speak('en');
    for (const width of [PHONE, 296]) {
      await page.resize(width);
      const [finer, coarser] = page
        .all('.word')
        .map((word) => page.place(word));
      expect(coarser.to - coarser.from).toBeGreaterThan(
        page.place('.ring').to - page.place('.ring').from,
      );
      expect(coarser.to).toBe(width);
      expect(coarser.from - finer.to).toBeGreaterThan(5);
    }
  });

  describe('held down', () => {
    useFakeClock();

    it('go on until they are let go, or until there is no further step', async () => {
      const [, coarser] = keys();
      const press = (type: string) =>
        coarser.dispatchEvent(
          new PointerEvent(type, { bubbles: true, isPrimary: true, button: 0 }),
        );
      press('pointerdown');
      await advance(420 + 2 * 110);
      expect(page.host.steps).toEqual([1, 1, 1]);

      page.host.coarser.set(undefined);
      await page.drawn();
      await advance(1000);
      press('pointerup');
      await advance(0);
      expect(page.host.steps).toEqual([1, 1, 1]);
    });
  });
});
