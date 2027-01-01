import { Component, signal, ViewEncapsulation } from '@angular/core';

import { DrawnPart } from '../../../../../test-utils/drawn-part';
import { tap } from '../../../../../test-utils/tap';
import type { Told } from '../../told';
import { UnitsLineComponent } from '../units-line.component';

@Component({
  imports: [UnitsLineComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [style.width.px]="width()">
    <app-units-line (told)="told.push($event)" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(358);
  public readonly told: Told[] = [];
}

describe('the line that leads to the units of the amounts', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  it('says what is there, and opens its sheet', () => {
    tap(page.find('.page'), 'Einheiten und Rechner');

    expect(page.find('button').ariaHasPopup).toBe('dialog');
    expect(page.host.told).toEqual([{ do: 'open', sheet: 'amounts' }]);
  });

  it('is touched on 44 from side to side, its arrow right behind the last word', async () => {
    for (const [width, textSize] of [
      [358, 100],
      [296, 200],
    ] as const) {
      await page.resize(width, textSize);

      const key = page.place('button');
      expect([key.from, key.to]).toEqual([12, width - 12]);
      expect(key.bottom - key.top).toBeGreaterThanOrEqual(44);
      const range = document.createRange();
      range.selectNodeContents(page.find('.text'));
      const lines = [...range.getClientRects()];
      const arrow = page.find('.arrow').getBoundingClientRect();
      expect(arrow.left).toBeGreaterThanOrEqual(lines.at(-1).right);
      expect(arrow.left - lines.at(-1).right).toBeLessThan(arrow.width / 2);
      expect(arrow.top).toBeLessThan(lines.at(-1).bottom);
      expect(arrow.bottom).toBeGreaterThan(lines.at(-1).top);
    }
  });
});
