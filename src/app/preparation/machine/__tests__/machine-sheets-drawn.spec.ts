import { Component, signal, ViewEncapsulation } from '@angular/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { lagState } from '../../../../stores/preparations/lag-rules';
import { StopEntry } from '../../../../stores/preparations/machine-rules';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { MachineStopSheetComponent } from '../machine-stop-sheet.component';
import { LagTexts } from '../machine-texts';

const SIZES = [
  [320, 100],
  [390, 100],
  [320, 200],
  [390, 200],
] as const;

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
  /** Where each part begins below the first words, and where the last one ends. */
  const places = () => {
    const from = part.place('.mode').top;
    const parts = part.all('.part').map((each) => part.place(each));
    return [...parts.map(({ top }) => top), parts.at(-1).bottom].map(
      (place) => place - from,
    );
  };

  for (const [width, textSize] of SIZES) {
    it(`keeps its height while the weight is taken off, at ${width} and ${textSize} %`, async () => {
      await resize(width, textSize);
      const before = places();

      part.find('.switch-off').click();
      await part.drawn();

      expect(part.find('app-stepper').classList).toContain('is-off');
      const after = places();
      expect(after.length).toBe(before.length);
      for (const [at, place] of after.entries()) {
        expect(Math.abs(place - before[at]))
          .withContext(`part ${at}`)
          .toBeLessThanOrEqual(1);
      }
    });
  }

  it('warns no longer of the volume while the weight is off', async () => {
    const shown = () =>
      part
        .all('.volume [aria-live] *')
        .concat(part.all('.volume [aria-live]'))
        .filter((each) => getComputedStyle(each).visibility === 'visible')
        .map((each) => each.innerText)
        .join(' ');
    expect(shown()).toContain('Kleiner als');

    part.find('.switch-off').click();
    await part.drawn();

    expect(shown()).not.toContain('Kleiner als');
    expect(shown()).toContain('an der Maschine eingestellt');
  });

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
