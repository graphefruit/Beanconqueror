import { Component, signal, ViewEncapsulation } from '@angular/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { MachineLink } from '../../../../services/machine-link.service';
import { lagState } from '../../../../stores/preparations/lag-rules';
import { StopEntry } from '../../../../stores/preparations/machine-rules';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { MachineStopSheetComponent } from '../machine-stop-sheet.component';
import { MachineTestSheetComponent } from '../machine-test-sheet.component';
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
    @if (isOpen()) {
      <app-machine-stop-sheet
        title="P3: Barista-Modus"
        program="P3"
        mode="Nur im Barista-Modus · Programm 3"
        language="de"
        [entry]="entry()"
        [lagTexts]="texts"
        [volume]="volume()"
      />
    }
  </div>`,
})
class StopHostComponent {
  public readonly width = signal(320);
  public readonly isOpen = signal(true);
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

  /** The sheet as it opens at this weight, with nothing of what it showed before. */
  async function reopen(weight: number): Promise<void> {
    part.host.isOpen.set(false);
    await part.drawn();
    part.host.entry.set({ ...STOP, weight });
    part.host.isOpen.set(true);
    await part.drawn();
  }
  function expectSamePlaces(before: readonly number[]): void {
    const after = places();
    expect(after.length).toBe(before.length);
    for (const [at, place] of after.entries()) {
      expect(Math.abs(place - before[at]))
        .withContext(`part ${at}`)
        .toBeLessThanOrEqual(1);
    }
  }
  const isWarned = () => part.all('.volume [aria-live] .warn').length > 0;

  for (const [width, textSize] of [...SIZES, [600, 200]] as const) {
    for (const [name, weight] of [
      ['the weight is switched on', 0],
      ['the weight is set past the volume', 29.5],
    ] as const) {
      it(`has room for the warning of the volume before ${name}, at ${width} and ${textSize} %`, async () => {
        await resize(width, textSize);
        await reopen(weight);
        expect(isWarned()).toBeFalse();
        const before = places();

        part.find('app-stepper button:last-of-type').click();
        await part.drawn();

        expect(isWarned()).toBeTrue();
        expectSamePlaces(before);
      });
    }

    it(`keeps its height while the weight is taken off, at ${width} and ${textSize} %`, async () => {
      await resize(width, textSize);
      const before = places();

      part.find('.switch-off').click();
      await part.drawn();

      expect(part.find('app-stepper').classList).toContain('is-off');
      expectSamePlaces(before);
    });
  }

  it('shows "off" as large as the number it takes the place of', async () => {
    const size = () =>
      getComputedStyle(part.find('app-stepper input')).fontSize;
    const before = size();

    part.find('.switch-off').click();
    await part.drawn();

    expect(part.find('app-stepper').classList).toContain('is-off');
    expect(size()).toBe(before);
  });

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

@Component({
  imports: [MachineTestSheetComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<div class="page" lang="de" [style.width.px]="width()">
    @if (isOpen()) {
      <app-machine-test-sheet
        name="Sanremo YOU"
        [reading]="reading()"
        [preparation]="preparation"
      />
    }
  </div>`,
})
class TestHostComponent {
  public readonly width = signal(320);
  public readonly reading = signal<'values' | 'shot'>('values');
  /** It reads as soon as it is there. */
  public readonly isOpen = signal(false);
  public readonly preparation: IPreparation;

  public constructor() {
    const preparation = new Preparation();
    preparation.connectedPreparationDevice.type =
      PreparationDeviceType.SANREMO_YOU;
    this.preparation = JSON.parse(JSON.stringify(preparation)) as IPreparation;
  }
}

describe('MachineTestSheetComponent as it is drawn', () => {
  const part = new DrawnPart<TestHostComponent>();
  let answer: (reachable: string) => void;
  let report: (values: unknown) => void;

  beforeEach(() =>
    part.open(TestHostComponent, [
      { provide: Announcer, useValue: { announce: () => undefined } },
      {
        provide: MachineLink,
        useValue: {
          reachable: () => new Promise((resolve) => (answer = resolve)),
          readValues: () => new Promise((resolve) => (report = resolve)),
          lastShotReadable: () => new Promise((resolve) => (report = resolve)),
        },
      },
    ]),
  );
  afterEach(() => {
    part.close();
    refreshTextScale(document);
  });

  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    await part.drawn();
  }

  const ENDS: ['values' | 'shot', string, string, unknown][] = [
    ['values', 'values', 'ok', { pressure: 10.4, temperature: 117 }],
    ['values', 'no values', 'ok', undefined],
    ['values', 'a machine that is off', 'no', undefined],
    ['values', 'no access to the Wi-Fi', 'blocked', undefined],
    ['shot', 'a last shot', 'ok', true],
    ['shot', 'no last shot', 'ok', false],
  ];
  const TEST_SIZES = [
    ...SIZES,
    [320, 110],
    [320, 115],
    [320, 125],
    [360, 115],
    [360, 125],
    [375, 150],
    [390, 125],
  ] as const;
  /** Where the names of the steps and the key below them stand. */
  const places = () =>
    [...part.all('.step'), part.find('.again')].map(
      (each) => part.place(each).top,
    );

  for (const [width, textSize] of TEST_SIZES) {
    for (const [reading, name, reachable, values] of ENDS) {
      it(`is as high from the start as with ${name}, at ${width} and ${textSize} %`, async () => {
        await part.resize(width, textSize);
        refreshTextScale(document);
        part.host.reading.set(reading);
        part.host.isOpen.set(true);
        await settle();
        const before = places();
        const expectSamePlaces = (when: string) => {
          for (const [at, place] of places().entries()) {
            expect(Math.abs(place - before[at]))
              .withContext(`${when}, place ${at}`)
              .toBeLessThanOrEqual(1);
          }
        };

        answer(reachable);
        await settle();
        expectSamePlaces('once it is reached or not');
        if (reachable === 'ok') {
          report(values);
          await settle();
          expectSamePlaces('once it has reported or not');
        }

        expect(part.find('.done, .failed')).toBeTruthy();
      });
    }
  }
});
