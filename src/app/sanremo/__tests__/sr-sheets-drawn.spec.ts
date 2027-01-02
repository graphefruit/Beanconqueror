import './load-first';

import { Component, signal, ViewEncapsulation } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { refreshTextScale } from '../../../classes/angular/text-scale';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { sanremoTestProfile } from '../../../stores/sanremo/__tests__/sanremo-test-profiles';
import { DrawnPart } from '../../../test-utils/drawn-part';
import { SrExitSheetComponent } from '../sr-exit-sheet.component';
import { SrStageSheetComponent } from '../sr-stage-sheet.component';

@Component({
  imports: [SrExitSheetComponent, SrStageSheetComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../test-utils/drawn-part.scss',
    '../../../theme/bq-tokens.scss',
    '../../../theme/_bq-blocks.scss',
  ],
  template: `<div class="page" lang="de" [style.width.px]="width()">
    <app-sr-stage-sheet [stage]="stage" [index]="1" [count]="3" language="de" />
    <app-sr-exit-sheet [exit]="stage.exits[0]" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(320);
  public readonly stage = sanremoTestProfile().stages[0];
}

describe('Sanremo profile sheets as they are drawn', () => {
  const part = new DrawnPart<HostComponent>();

  beforeEach(() =>
    part.open(HostComponent, [
      { provide: ModalController, useValue: {} },
      { provide: TabletLayoutService, useValue: { tablet: signal(false) } },
    ]),
  );
  afterEach(() => {
    part.close();
    refreshTextScale(document);
  });

  async function resize(width: number, textSize: number): Promise<void> {
    await part.resize(width, textSize);
    refreshTextScale(document);
    await part.drawn();
  }

  /** In how many lines the words of an element stand. */
  function linesOf(element: HTMLElement): number {
    const range = document.createRange();
    range.selectNodeContents(element);
    return new Set(
      [...range.getClientRects()]
        .filter(({ width }) => width > 1)
        .map(({ bottom }) => Math.round(bottom)),
    ).size;
  }

  for (const width of [320, 390]) {
    it(`has each foot on one line, its keys as wide as each other, at ${width}`, async () => {
      await resize(width, 100);
      for (const foot of part.all('.sr-foot')) {
        const keys = [...foot.querySelectorAll<HTMLElement>('ion-button')];
        const [first, second] = keys.map((key) => part.place(key));

        expect(keys.map(linesOf)).withContext(foot.innerText).toEqual([1, 1]);
        expect(second.top).toBe(first.top);
        expect(first.bottom - first.top).toBe(48);
        expect(
          Math.abs(second.to - second.from - (first.to - first.from)),
        ).toBeLessThanOrEqual(1);
      }
    });

    it(`shows the whole name of each choice at ${width} and 200 %`, async () => {
      await resize(width, 200);
      const labels = part
        .all('ion-radio')
        .map((radio) =>
          radio.shadowRoot.querySelector<HTMLElement>('[part="label"]'),
        );

      expect(labels.length).toBe(14);
      for (const label of labels) {
        expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
        expect(getComputedStyle(label).whiteSpace).toBe('normal');
        const row = part.place(
          (label.getRootNode() as ShadowRoot).host.closest('ion-item'),
        );
        const { top, bottom } = part.place(label);
        for (const room of [top - row.top, row.bottom - bottom]) {
          expect(room).toBeGreaterThanOrEqual(12);
        }
      }
    });
  }
});
