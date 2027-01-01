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
