import { Component, signal, ViewEncapsulation } from '@angular/core';

import { refreshTextScale } from '../../../classes/angular/text-scale';
import { DrawnPart } from '../../../test-utils/drawn-part';
import {
  ReportedValuesComponent,
  ReportRow,
} from '../reported-values.component';

const ROWS: readonly ReportRow[] = [
  {
    key: 'BREW_DATA_GRIND_SIZE',
    value: [{ number: '350', unit: 'µm' }],
    hint: 'GRINDER.SCALE_NOT_MICRON',
    target: 'scale',
  },
  {
    key: 'MILL_SPEED',
    value: [{ number: '900', unit: 'U/min' }],
    hint: 'GRINDER.GOES_THERE',
  },
];

@Component({
  imports: [ReportedValuesComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../test-utils/drawn-part.scss',
    '../../../theme/bq-tokens.scss',
    '../../../theme/_bq-blocks.scss',
  ],
  template: `<div class="page" lang="de" [style.width.px]="width()">
    <app-reported-values [rows]="rows" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  protected readonly rows = ROWS;
}

describe('The values that a device reports, as they are drawn', () => {
  const part = new DrawnPart<HostComponent>();

  beforeEach(() => part.open(HostComponent));
  afterEach(() => {
    part.close();
    refreshTextScale(document);
  });

  for (const [width, textSize] of [
    [320, 100],
    [390, 100],
    [320, 130],
    [320, 200],
    [390, 200],
  ]) {
    it(`sets the arrow of a row beside its value and its sentence below both, at ${width} and ${textSize} %`, async () => {
      await part.resize(width, textSize);
      refreshTextScale(document);
      await part.drawn();

      const arrow = part.place('.leads .arrow');
      const value = part.place('.leads .value');
      const middle = (arrow.top + arrow.bottom) / 2;
      expect(middle).toBeGreaterThan(value.top);
      expect(middle).toBeLessThan(value.bottom);
      expect(arrow.from).toBeGreaterThanOrEqual(value.to);
      const [leading, plain] = part
        .all('.hint')
        .map((hint) => part.place(hint));
      expect([leading.from, leading.to]).toEqual([plain.from, plain.to]);
      expect(leading.top).toBeGreaterThanOrEqual(arrow.bottom);
      // No name is squeezed by what stands beside it.
      const name = part.place('.leads .words');
      expect(name.to - name.from).toBeGreaterThan(100);
    });
  }
});
