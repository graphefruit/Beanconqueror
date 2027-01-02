import { Component, signal, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { GrinderDevice } from '../../../../classes/devices/grinderBluetoothDevice';
import { GrinderType } from '../../../../classes/devices/types';
import { Mill } from '../../../../classes/mill/mill';
import { Settings } from '../../../../classes/settings/settings';
import { IMill, IMillBurr } from '../../../../interfaces/mill/iMill';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIImage } from '../../../../services/uiImage';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeviceState } from '../../../../stores/devices/device-state';
import { MillStore } from '../../../../stores/mills/mill.store';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { MillDetailComponent } from '../mill-detail.component';

const LONG_NAME = 'Originalmahlscheibensatz mit Titannitridbeschichtung';
const ONE_WORD = 'Donaudampfschifffahrtsmahlscheibe';
const IN_WORDS = 'etwas feiner als beim letzten Mal';

function burr(uuid: string, name: string): IMillBurr {
  return { config: { uuid, unix_timestamp: 1 }, name, archived: false };
}

function grinder(): IMill {
  const mill = new Mill();
  mill.name = 'Mühle';
  mill.config.uuid = 'mill';
  mill.grind_scale = { kind: 'micron', step: 5, min: 0, max: 1000 };
  mill.burrs = [burr('mill', LONG_NAME), burr('word', ONE_WORD)];
  mill.connectedMillDevice = {
    type: GrinderType.BOOKOO_MOTTO,
    bluetoothId: 'AA:BB',
    bluetoothName: 'BOOKOO MT80 1',
    label: '',
    stayConnected: true,
  };
  return JSON.parse(JSON.stringify(mill)) as IMill;
}

function brew(at: number, values: Record<string, unknown>) {
  return {
    config: { uuid: `brew${at}`, unix_timestamp: 1_700_000_000 + at },
    mill: 'mill',
    bean: 'house',
    method_of_preparation: 'v60',
    rating: 0,
    ...values,
  };
}

const BREWS = [
  brew(1, { grind_size: IN_WORDS, rating: 5 }),
  brew(2, { grind_size: '400', rating: 4, mill_burr: 'word' }),
  brew(3, { grind_size: '1000', rating: 3 }),
  brew(4, { grind_size: IN_WORDS }),
];

@Component({
  imports: [MillDetailComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<div class="page" [lang]="lang()" [style.width.px]="width()">
    <app-mill-detail [mill]="mill()" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(320);
  /** A browser may know no hyphens for a language, or not yet. */
  public readonly lang = signal('de');
  public readonly mill = signal(grinder());
}

describe('MillDetailComponent with long names and grind sizes in words', () => {
  const part = new DrawnPart<HostComponent>();
  const brews = signal(BREWS);

  async function resize(width: number, textSize: number): Promise<void> {
    await part.resize(width, textSize);
    refreshTextScale(document);
    await part.drawn();
  }

  beforeEach(() => {
    brews.set(BREWS);
    return part.open(HostComponent, [
      { provide: MillStore, useValue: { entries: signal([]) } },
      {
        provide: BrewUsageStore,
        useValue: { byMill: () => new Map(), storedBrewsOf: () => brews() },
      },
      {
        provide: BeanStore,
        useValue: {
          entries: signal([
            { config: { uuid: 'house' }, name: 'Hausmischung' },
          ]),
        },
      },
      {
        provide: PreparationStore,
        useValue: {
          entries: signal([{ config: { uuid: 'v60' }, name: 'V60' }]),
        },
      },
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

  /** What of the text of an element leaves the card it is in. */
  function beyondItsCard(element: HTMLElement): number {
    const range = document.createRange();
    range.selectNodeContents(element);
    const card = element.closest('section').getBoundingClientRect();
    return range.getBoundingClientRect().right - card.right;
  }

  it('sets its rows from edge to edge of their card', async () => {
    await resize(390, 100);
    for (const group of ['burrs', 'scale', 'connection']) {
      const card = part.place(`[data-group=${group}] section`);
      const row = part.place(`[data-group=${group}] ion-item`);
      expect([row.from, row.to])
        .withContext(group)
        .toEqual([card.from, card.to]);
    }
    const lamp = part.place('[data-group=connection] .lamp');
    expect(lamp.to - lamp.from).toBe(13);
    expect(lamp.bottom - lamp.top).toBe(13);
  });

  it('draws one dot before the word of a grinder that is connected', async () => {
    TestBed.inject(DeviceState).setGrinder({
      device_id: 'AA:BB',
      device_name: '',
    } as GrinderDevice);
    await part.drawn();
    const standings = part.all('app-standing.on');
    expect(standings.length).toBe(2);
    for (const standing of standings) {
      expect(getComputedStyle(standing, '::before').content).toBe('none');
    }
  });

  it('keeps how a grinder without its device stands in one line at 320', async () => {
    part.host.mill.set({
      ...grinder(),
      model: 'bookoo-motto-80',
      connectedMillDevice: undefined,
    });
    await resize(320, 100);
    const { top, bottom } = part.place('.standing');
    expect(bottom - top).toBeLessThan(25);
    expect(part.place('.standing').to).toBeLessThan(320);
  });

  it('sets the sentence about old grind sizes apart from the heading and the first bean', async () => {
    brews.set([brew(1, { grind_size: IN_WORDS })]);
    part.host.mill.set({ ...grinder(), burrs: [] });
    await resize(390, 100);
    const sentence = part.find('[data-group=grind] .old');
    expect(getComputedStyle(sentence).paddingTop).toBe('12px');
    const bean = part.find('[data-group=grind] .line');
    expect(getComputedStyle(bean).borderTopWidth).toBe('1px');
  });

  it('names a grinder without a name by its model, not by its address', async () => {
    part.host.mill.set({
      ...grinder(),
      connectedMillDevice: {
        ...grinder().connectedMillDevice,
        bluetoothName: '',
      },
    });
    await part.drawn();
    expect(part.find('[data-group=connection] .name').textContent.trim()).toBe(
      'Bookoo Motto 80',
    );
  });

  for (const [width, textSize] of [
    [320, 100],
    [390, 100],
    [320, 200],
    [390, 200],
  ]) {
    it(`gives a best brew with a grind size in words the width of the row, at ${width} and ${textSize} %`, async () => {
      await resize(width, textSize);
      const row = part.find('.best');
      const [bean, grind] = ['.bean', '.bq-figure'].map((selector) =>
        row.querySelector<HTMLElement>(selector),
      );

      expect(grind.textContent).toBe(IN_WORDS);
      expect(part.place(grind).top).toBeGreaterThanOrEqual(
        part.place(bean).bottom,
      );
      expect(beyondItsCard(grind)).toBeLessThan(0);
      expect(bean.scrollWidth).toBeLessThanOrEqual(bean.clientWidth);
      expect(getComputedStyle(grind).fontSize).toBe(
        `${(16 * textSize) / 100}px`,
      );
      // A number stays beside the bean while there is room.
      expect(part.all('.best:not(.wordy)').length).toBe(2);
    });

    it(`breaks the grind size of a best brew that is one long word with a hyphen, at ${width} and ${textSize} %`, async () => {
      brews.set([brew(1, { grind_size: ONE_WORD.repeat(2), rating: 5 })]);
      await resize(width, textSize);
      const grind = part.find('.best .bq-figure');

      expect(grind.textContent).toBe(ONE_WORD.repeat(2));
      expect(beyondItsCard(grind)).toBeLessThan(0);
      expect(grind.scrollWidth).toBeLessThanOrEqual(grind.clientWidth);
      expect(getComputedStyle(grind).hyphens).toBe('auto');
    });

    it(`keeps the best brew of a bean within its card, at ${width} and ${textSize} %`, async () => {
      for (const grind_size of [IN_WORDS, ONE_WORD.repeat(2)]) {
        brews.set([brew(1, { grind_size, rating: 5 })]);
        await resize(width, textSize);
        const best = part.find('.line app-star-text');

        expect(best.textContent).toContain(grind_size);
        expect(beyondItsCard(best)).withContext(grind_size).toBeLessThan(0);
        expect(getComputedStyle(best).hyphens).toBe('auto');
      }
    });

    for (const lang of ['de', 'zxx']) {
      it(`shows the last grind size of burrs with a long name, at ${width} and ${textSize} %, in ${lang}`, async () => {
        part.host.lang.set(lang);
        await resize(width, textSize);
        for (const row of part.all('ion-item.burr')) {
          const last = row.querySelector<HTMLElement>('.last');
          const words = row.querySelector('ion-label').getBoundingClientRect();

          expect(last.getBoundingClientRect().right)
            .withContext(row.textContent)
            .toBeLessThanOrEqual(words.right);
          expect(beyondItsCard(row.querySelector('.name'))).toBeLessThan(0);
        }
      });
    }

    it(`sets a last grind size in words below the name of its burrs, at ${width} and ${textSize} %`, async () => {
      await resize(width, textSize);
      const row = part
        .all('ion-item.burr')
        .find((item) => item.querySelector('.wordy'));
      const [name, last] = ['.words', '.last'].map((selector) =>
        part.place(row.querySelector(selector)),
      );

      expect(last.top).toBeGreaterThanOrEqual(name.bottom);
    });
  }

  it('keeps 12 between the heading and the part of the first burrs where no strip lies between', () => {
    expect(part.all('app-filter-strip').length).toBe(0);
    const heading = part.find('[data-group="grind"] .bq-section-head');

    expect(part.place('.burrs').top - part.place(heading).bottom).toBeCloseTo(
      12,
      0,
    );
  });

  it('breaks long names with a hyphen, in the burrs, their part and the rows of beans', () => {
    for (const selector of ['.burr .name', '.burrs .text', '.line .bean']) {
      expect(getComputedStyle(part.find(selector)).hyphens)
        .withContext(selector)
        .toBe('auto');
    }
  });

  it('draws one dot for what is installed, in the burrs and in their part', () => {
    for (const selector of ['.on', '.note']) {
      const dot = getComputedStyle(part.find(selector), '::before');
      expect([dot.width, dot.height])
        .withContext(selector)
        .toEqual(['13px', '13px']);
    }
  });
});
