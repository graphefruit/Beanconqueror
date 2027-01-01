import { Component, signal, ViewEncapsulation } from '@angular/core';

import moment from 'moment';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIImage } from '../../../../services/uiImage';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { MillStore } from '../../../../stores/mills/mill.store';
import { storedPreparation } from '../../../../stores/preparations/__tests__/preparation-fixtures';
import { MachinePower } from '../../../../stores/preparations/preparation-device-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { PreparationDetailViewComponent } from '../preparation-detail-view.component';

const NOW = moment().hour(9).minute(15).unix();

function brew(values: Record<string, unknown> = {}) {
  return {
    config: { uuid: 'brew', unix_timestamp: NOW },
    method_of_preparation: 'method',
    bean: 'house',
    rating: 5,
    grind_weight: 15,
    brew_quantity: 250,
    brew_time: 165,
    grind_size: '24',
    ...values,
  };
}

@Component({
  imports: [PreparationDetailViewComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<div class="page" lang="de" [style.width.px]="width()">
    <app-preparation-detail-view
      [preparation]="preparation()"
      [power]="power()"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(320);
  public readonly power = signal<MachinePower>('checking');
  public readonly preparation = signal<IPreparation>(
    storedPreparation('method', {
      name: 'V60',
      type: PREPARATION_TYPES.V60,
      style_type: PREPARATION_STYLE_TYPE.POUR_OVER,
      connectedPreparationDevice: {
        type: PreparationDeviceType.SANREMO_YOU,
        url: 'http://machine',
        customParams: {},
      } as IPreparation['connectedPreparationDevice'],
    }),
  );
}

/** The detail of a method in the words and the fonts of the app. */
describe('PreparationDetailViewComponent, as drawn', () => {
  const part = new DrawnPart<HostComponent>();
  let brews: ReturnType<typeof signal<Record<string, unknown>[]>>;

  const SIZES = [
    [320, 100],
    [390, 100],
    [600, 100],
    [320, 200],
    [390, 200],
  ] as const;

  async function resize(width: number, textSize: number): Promise<void> {
    await part.resize(width, textSize);
    refreshTextScale(document);
    await part.drawn();
    // The observer of the width reports with the next frame.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await part.drawn();
  }

  beforeEach(async () => {
    brews = signal([brew()]);
    await part.open(HostComponent, [
      {
        provide: BrewUsageStore,
        useValue: {
          byPreparation: () => new Map(),
          storedBrewsOf: () => brews(),
        },
      },
      {
        provide: BeanStore,
        useValue: {
          entries: signal([
            { config: { uuid: 'house' }, name: 'Hausmischung' },
          ]),
        },
      },
      { provide: MillStore, useValue: { entries: signal([]) } },
      {
        provide: SettingsStore,
        useValue: { settings: signal(new Settings()) },
      },
      { provide: UIImage, useValue: {} },
      { provide: UIBrewHelper, useValue: {} },
    ]);
  });
  afterEach(() => {
    part.close();
    refreshTextScale(document);
  });

  const SUCCESS = 'app-preparation-success';
  const cells = () => part.all(`${SUCCESS} .bq-card-value`);
  /** The words of an element as drawn, not its box, which may be wider or narrower. */
  const words = (element: Element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getBoundingClientRect();
  };

  for (const [width, textSize] of SIZES) {
    it(`names each value of the last success below it, at ${width} and ${textSize} %`, async () => {
      await resize(width, textSize);

      expect(cells().length).toBe(3);
      for (const cell of cells()) {
        const [name, value] = [
          cell.querySelector('dt'),
          cell.querySelector('dd'),
        ].map((each) => each.getBoundingClientRect());
        expect(name.top).toBeGreaterThanOrEqual(value.bottom - 1);
      }
      if (textSize === 200) {
        expect(getComputedStyle(cells()[0].querySelector('dd')).fontSize).toBe(
          '44px',
        );
      }
    });

    it(`moves nothing as the machine answers and is switched on, at ${width} and ${textSize} %`, async () => {
      await resize(width, textSize);
      const places = [];
      for (const power of ['checking', 'off', 'on', 'offline'] as const) {
        part.host.power.set(power);
        await part.drawn();
        places.push({
          name: part.place('.device .name').top,
          below: part.place('.settings').top,
        });
      }

      for (const place of places) {
        expect(Math.abs(place.name - places[0].name)).toBeLessThanOrEqual(1);
        expect(Math.abs(place.below - places[0].below)).toBeLessThanOrEqual(1);
      }
    });
  }

  for (const width of [320, 390]) {
    for (const [name, values] of [
      ['a brew of twelve hours', { brew_time: 43_200 }],
      ['a dose of a kilogram', { grind_weight: 1000.5, brew_quantity: 9000 }],
      ['a grind size in words', { grind_size: 'mittelfein-grob' }],
      [
        'all of them',
        {
          brew_time: 43_200,
          grind_weight: 1000.5,
          brew_quantity: 9000,
          grind_size: 'Filterkaffee',
        },
      ],
    ] as const) {
      it(`keeps ${name} in its place and in the card, at ${width}`, async () => {
        brews.set([brew(values)]);
        await resize(width, 100);
        const card = part.find(`${SUCCESS} app-card-values`);
        const end = card.getBoundingClientRect().right;

        cells().forEach((cell, index) => {
          const value = words(cell.querySelector('dd > span'));
          expect(value.right).toBeLessThanOrEqual(end + 0.5);
          const next = cells()[index + 1]?.getBoundingClientRect();
          if (next && next.top < value.bottom) {
            expect(next.left - value.right).toBeGreaterThanOrEqual(3.5);
          }
        });
      });
    }
  }

  it('goes back to its places side by side once they fit again', async () => {
    const isOneRow = () =>
      new Set(cells().map((cell) => cell.getBoundingClientRect().top)).size ===
      1;
    await resize(390, 100);
    expect(isOneRow()).toBeTrue();
    brews.set([
      brew({
        brew_time: 43_200,
        grind_weight: 1000.5,
        grind_size: 'Filterkaffee',
      }),
    ]);
    await part.drawn();
    expect(isOneRow()).toBeFalse();
    await resize(600, 100);
    expect(isOneRow()).toBeTrue();
  });
});
