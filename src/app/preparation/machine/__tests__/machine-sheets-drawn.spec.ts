import { Component, signal, ViewEncapsulation } from '@angular/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { lagState } from '../../../../stores/preparations/lag-rules';
import { StopEntry } from '../../../../stores/preparations/machine-rules';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { MachineStopSheetComponent } from '../machine-stop-sheet.component';
import { LagTexts } from '../machine-texts';

const MISSES = [1.1, -0.6, 0.3, -0.8, 0.9, 0.2, -0.4, 0.8, -0.7, 0.4];

const STOP: StopEntry = {
  mode: 'barista',
  program: 'P3',
  weightParam: 'stopAtWeightP3',
  weight: 36,
  lag: {
    key: 'P3',
    mode: 'barista',
    param: 'residualLagTimeP3',
    seconds: 0.7,
    reset: 0.9,
    min: 0,
    learned: true,
    misses: MISSES,
    summary: lagState(MISSES, false),
  },
};

const TEXTS: LagTexts = {
  label: 'Programm 3',
  seconds: '0,70 s',
  title: '0,70 s · schwankt',
  origin: 'gelernt aus 12 Shots',
  alt: 'Letzte 10 Shots: 4 innerhalb ±0,5 g, Mittel +0,1 g',
  hint: 'Die Shots streuen um mehr als 1 g. Prüfe Waage und Ziel.',
  reset: 'Zurücksetzen auf 0,90 s',
};

@Component({
  imports: [MachineStopSheetComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<div class="page" lang="de" [style.width.px]="width()">
    <app-machine-stop-sheet
      title="P3: Barista-Modus"
      program="P3"
      mode="Nur im Barista-Modus · Programm 3"
      language="de"
      [entry]="entry()"
      [lagTexts]="texts"
      [volume]="volume()"
    />
  </div>`,
})
class StopHostComponent {
  public readonly width = signal(320);
  public readonly entry = signal(STOP);
  public readonly volume = signal(30);
  public readonly texts = TEXTS;
}

describe('MachineStopSheetComponent as it is drawn', () => {
  const part = new DrawnPart<StopHostComponent>();

  beforeEach(() => part.open(StopHostComponent));
  afterEach(() => {
    part.close();
    refreshTextScale(document);
  });

  async function resize(width: number, textSize: number): Promise<void> {
    await part.resize(width, textSize);
    refreshTextScale(document);
    await part.drawn();
  }

  for (const width of [320, 390]) {
    it(`keeps the unit of its large stepper off the edge of the pill, at ${width} and 200 %`, async () => {
      await resize(width, 200);
      const pill = part.place('app-stepper');
      const unit = part.place('app-stepper .unit');

      expect(pill.bottom - unit.bottom).toBeGreaterThanOrEqual(8);
      expect(part.place('app-stepper .number-line').top).toBeGreaterThanOrEqual(
        pill.top,
      );
    });
  }
});
