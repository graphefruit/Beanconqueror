import { Component, signal, ViewEncapsulation } from '@angular/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { ListRowComponent } from '../list-row.component';

@Component({
  imports: [ListRowComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
  ],
  template: `<div class="page" [style.width.px]="width()">
    <app-list-row
      leadFill
      title="EK43"
      panelId="card"
      [subtitle]="subtitle()"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(288);
  public readonly subtitle = signal<readonly string[]>([]);
}

@Component({
  imports: [ListRowComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
  ],
  template: `<div class="page" [dir]="dir()" [style.width.px]="width()">
    <app-list-row
      panelId="card"
      [titleLines]="1"
      [objectCard]="true"
      [tileAtLargeText]="false"
      title="Collection Sweet Daterra Grande Reserve"
    />
  </div>`,
})
class OneLineHostComponent {
  public readonly width = signal(288);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
}

describe('a Latin name kept to one line', () => {
  const part = new DrawnPart<OneLineHostComponent>();

  beforeEach(() => part.open(OneLineHostComponent));
  afterEach(() => {
    part.close();
    refreshTextScale(document);
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`loses its end and not its beginning, ${dir}`, async () => {
      part.host.dir.set(dir);
      await part.resize(288);
      const title = part.find('.title').getBoundingClientRect();
      const first = part.find('.first').getBoundingClientRect();
      const last = part.all('.word').at(-1).getBoundingClientRect();
      const name = part.find('.title bdi').getBoundingClientRect();
      expect(first.left).toBeCloseTo(name.left, 0);
      expect(last.right).toBeGreaterThan(title.right);
      if (dir === 'rtl') {
        // The beginning stands beside the arrow there, and keeps off it.
        const arrow = part.find('.chevron').getBoundingClientRect();
        expect(first.left - arrow.right).toBeGreaterThanOrEqual(4);
      }

      await part.resize(700);
      const whole = part.find('.title').getBoundingClientRect();
      const [from, to] = [
        part.find('.first').getBoundingClientRect().left,
        part.all('.word').at(-1).getBoundingClientRect().right,
      ];
      const start = dir === 'rtl' ? whole.right - to : from - whole.left;
      expect(start).toBeCloseTo(0, 0);
    });
  }

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`begins each line at its own start, so the sign of the cut has room, and one line stands at the edge, ${dir}`, async () => {
      part.host.dir.set(dir);
      for (const width of [288, 358]) {
        await part.resize(width, 200);
        refreshTextScale(document);
        await part.drawn();
        const name = part.find('.title bdi');
        expect(name.scrollHeight).toBeGreaterThan(name.clientHeight);
        expect(name.scrollWidth).toBe(name.clientWidth);
        const { left } = name.getBoundingClientRect();
        expect(part.find('.first').getBoundingClientRect().left).toBeCloseTo(
          left,
          0,
        );
      }
      await part.resize(900, 200);
      const title = part.place('.title');
      expect(part.place('.title bdi').from).toBeCloseTo(title.from, 0);
    });
  }
});

describe('the line below the name of a card with its picture at the edge', () => {
  const part = new DrawnPart<HostComponent>();

  beforeEach(() => part.open(HostComponent));
  afterEach(() => {
    part.close();
    refreshTextScale(document);
  });

  for (const [width, textSize] of [
    [288, 100],
    [320, 150],
    [620, 200],
  ]) {
    it(`begins each line of a part inside what is shown, ${width} wide at ${textSize} %`, async () => {
      for (const words of [
        'eingebaut: Originalmahlscheibensatz-Sonderanfertigung',
        'übernommen in „Mahlkönig EK43 aus dem großen Büro im zweiten Stock“',
      ]) {
        part.host.subtitle.set([words]);
        await part.resize(width, textSize);
        refreshTextScale(document);
        await part.drawn();

        const text = document.createRange();
        text.selectNodeContents(part.find('.piece'));
        const lines = [...text.getClientRects()];
        const shown = part.find('.sub').getBoundingClientRect();
        expect(lines.length).withContext(words).toBeGreaterThan(1);
        for (const line of lines) {
          expect(line.left)
            .withContext(words)
            .toBeGreaterThanOrEqual(shown.left - 0.1);
          expect(line.right)
            .withContext(words)
            .toBeLessThanOrEqual(shown.right + 0.1);
        }
        expect(Math.abs(lines.at(-1).left - lines[0].left))
          .withContext(words)
          .toBeLessThan(0.1);
      }
    });
  }
});
