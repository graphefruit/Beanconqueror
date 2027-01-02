import { Component, computed, signal, ViewEncapsulation } from '@angular/core';

import { ModalController } from '@ionic/angular';

import moment from 'moment';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import { IBean } from '../../../../interfaces/bean/iBean';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIHelper } from '../../../../services/uiHelper';
import {
  BeanUsageStore,
  buildBeanUsage,
} from '../../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { MillStore } from '../../../../stores/mills/mill.store';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { RoastingMachineStore } from '../../../../stores/roasting-machines/roasting-machine.store';
import { RoastIndexStore } from '../../../../stores/roasts/roast-index.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import type { BeanMenu } from '../../bean-menu';
import { BeanPacksComponent } from '../bean-packs.component';

const NOW = Date.parse('2026-12-22T12:00:00.000Z');

function bag(uuid: string, fields: Partial<IBean> = {}): IBean {
  const bean = Object.assign(new Bean(), {
    name: 'Kiambu AA',
    weight: 250,
    packGroupId: 'kiambu',
    roastingDate: '2026-12-08T09:00:00.000Z',
    rating: 4.5,
    ...fields,
  });
  bean.config.uuid = uuid;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

const BREWS = [
  {
    bean: 'opened',
    bean_weight_in: 18,
    mill: 'c40',
    method_of_preparation: 'v60',
    grind_size: '24 Klicks',
    config: { uuid: 'brew', unix_timestamp: NOW / 1000 },
  },
];
const ICE = {
  frozenDate: '2026-12-10T09:00:00.000Z',
  frozenGroupId: 'split',
  weight: 80,
};

@Component({
  imports: [BeanPacksComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<div class="page bq-page" [style.width.px]="width()">
    <app-bean-packs packs="kiambu" [menu]="menu" />
  </div>`,
})
class HostComponent {
  protected readonly menu = {} as BeanMenu;
  public readonly width = signal(390);
}

describe('BeanPacksComponent as it is drawn', () => {
  const part = new DrawnPart<HostComponent>();
  const entries = signal<readonly IBean[]>([]);
  let locale: string;

  beforeEach(async () => {
    locale = moment.locale();
    moment.locale('de');
    entries.set([
      bag('opened'),
      bag('full'),
      bag('ice1', ICE),
      bag('ice2', ICE),
      bag('past', { finished: true }),
    ]);
    await part.open(HostComponent, [
      ...[ModalController, UIHelper, UIAnalytics].map((provide) => ({
        provide,
        useValue: {},
      })),
      {
        provide: BeanStore,
        useValue: {
          entries,
          byUuid: computed(
            () => new Map(entries().map((bean) => [bean.config.uuid, bean])),
          ),
        },
      },
      {
        provide: BeanUsageStore,
        useValue: { usage: signal(buildBeanUsage(BREWS)) },
      },
      {
        provide: BrewUsageStore,
        useValue: {
          storedBrewsOf: (_key: string, uuid: string) =>
            BREWS.filter((brew) => brew.bean === uuid),
        },
      },
      {
        provide: MillStore,
        useValue: {
          entries: signal([
            { config: { uuid: 'c40' }, name: 'Comandante C40', burrs: [] },
          ]),
        },
      },
      {
        provide: PreparationStore,
        useValue: {
          entries: signal([{ config: { uuid: 'v60' }, name: 'V60' }]),
        },
      },
      { provide: RoastingMachineStore, useValue: { entries: signal([]) } },
      { provide: RoastIndexStore, useValue: { index: signal({}) } },
      { provide: AppClock, useValue: { today: signal(NOW) } },
      {
        provide: SettingsStore,
        useValue: {
          settings: signal(
            Object.assign(new Settings(), { show_archived_beans: true }),
          ),
        },
      },
    ]);
  });
  afterEach(() => {
    part.close();
    refreshTextScale(document);
    moment.locale(locale);
  });

  async function sized(width: number, textSize: number): Promise<void> {
    await part.resize(width, textSize);
    refreshTextScale(document);
    await part.drawn();
  }

  for (const [width, textSize] of [
    [320, 100],
    [320, 200],
    [390, 100],
  ]) {
    it(`keeps every part within its card at ${width} and ${textSize} %`, async () => {
      await sized(width, textSize);
      part.find('.archive button').click();
      await part.drawn();
      const card = part.place('[data-group="packs"] section');

      for (const each of part.all(
        'button.open, .bag, .bag span, .archive button, .archive .text, .grinds li > *:not(.visually-hidden), .way',
      )) {
        const { from, to } = part.place(each);
        expect(from)
          .withContext(each.className)
          .toBeGreaterThanOrEqual(card.from);
        expect(to).withContext(each.className).toBeLessThanOrEqual(card.to);
      }
      expect(part.place('.packs').to).toBeLessThanOrEqual(card.to);
      expect(part.find('.page').scrollWidth).toBe(width);
    });
  }

  it('stands the rows in line with their heading, and the portions of a bag in from it by 14', async () => {
    await sized(390, 100);
    const icon = part.place('[data-group="packs"] .bq-section-head').from;
    const [first] = part.all('[data-group="packs"] .open .name');
    expect(part.place(first).from).toBe(icon + 16);
    expect(part.place('.bag-name').from).toBe(icon + 16);
    expect(part.place('.portions .open .name').from).toBe(icon + 30);
  });

  it('folds the archived bags in a card 52 high, whose rows follow below a line', async () => {
    await sized(390, 100);
    const card = () => part.place('.alone');
    expect(card().bottom - card().top).toBe(52);

    part.find('.archive button').click();
    await part.drawn();
    expect(part.place('.archive .listed').bottom).toBe(card().bottom);
    expect(getComputedStyle(part.find('.archive .listed')).borderTopWidth).toBe(
      '1px',
    );
  });

  it('keeps the signs of the archive and lets the line of a split bag breathe at large text', async () => {
    await sized(320, 200);
    const sizes = part
      .all('.archive button ion-icon')
      .map((icon) => getComputedStyle(icon).fontSize);
    expect(sizes).toEqual(['22px', '20px']);
    // The word and the count have room on one line, a 2 being wider than a 1.
    part.find('.archive .count').textContent = '· 2';
    const key = part.place('.archive button');
    const words = part.find('.archive .text');
    expect(key.bottom - key.top)
      .withContext(`${words.clientWidth} for the words`)
      .toBeLessThan(90);

    const bag = part.place('.bag');
    expect(part.place('.bag-name').top - bag.top).toBeGreaterThanOrEqual(10);
    expect(bag.bottom - part.place('.amount').bottom).toBeGreaterThanOrEqual(
      10,
    );
    expect(getComputedStyle(part.find('.bag-name')).lineHeight).toBe('44.8px');
  });

  it('gives the name of the way to the brews its line alone at large text, the count and the arrow the one below', async () => {
    const row = (selector = '') =>
      part.place(`.way:has(.bq-figure) ${selector}`.trim());
    await sized(390, 100);
    expect(row('.bq-figure').top).toBeLessThan(row('.name').bottom);

    await sized(320, 200);
    expect(row('.name').from).toBe(row().from + 14);
    expect(row('.name').to).toBe(row().to - 14);
    expect(row('.bq-figure').top).toBeGreaterThanOrEqual(row('.name').bottom);
    expect(row('.bq-figure').from).toBe(row('.name').from);
    expect(row('ion-icon').to).toBe(row('.name').to);
    expect(row('ion-icon').top).toBeGreaterThanOrEqual(row('.name').bottom);
  });

  it('draws the frame of the focus around the words of a row', async () => {
    await sized(390, 100);
    const row = part.find('button.open');
    row.focus({ focusVisible: true });
    expect(getComputedStyle(row).outlineOffset).toBe('2px');
  });

  it('puts the grind size at the end of its line, below it at large text', async () => {
    await sized(390, 100);
    const name = () => part.place('.grinds .with');
    const grind = () => part.place('.grinds .grind');
    expect(grind().top).toBeLessThan(name().bottom);
    expect(grind().to).toBe(part.place('[data-group="grind"] section').to - 16);

    await sized(390, 200);
    expect(grind().top).toBeGreaterThanOrEqual(name().bottom);
  });

  it('has the values in two columns where a screen of 900 has room for them', async () => {
    const tops = () =>
      part.all('.values section').map((each) => part.place(each));
    // That less its edges, with the gutter of the page.
    await sized(856, 100);
    const [first, second] = tops();
    expect(second.from).toBeGreaterThan(first.to);
    expect(second.top).toBe(first.top);
    expect(first.top - part.place('.alone').bottom).toBe(12);
    await sized(855, 100);
    expect(tops()[1].from).toBe(first.from);
  });
});
