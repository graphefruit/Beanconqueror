import { Component, computed, signal, ViewEncapsulation } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import { IBean } from '../../../../interfaces/bean/iBean';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../../services/uiBeanHelper';
import { UIHelper } from '../../../../services/uiHelper';
import {
  BeanUsage,
  BeanUsageStore,
} from '../../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { RoastingMachineStore } from '../../../../stores/roasting-machines/roasting-machine.store';
import { roastIndex } from '../../../../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../../../../stores/roasts/roast-index.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { BeanMenu } from '../../bean-menu';
import { BeansDetailComponent } from '../beans-detail.component';

function received(): IBean {
  const bean = new Bean();
  Object.assign(bean, {
    name: 'Kiambu AA',
    weight: 250,
    qr_code: 'qr',
    shared: true,
  });
  bean.config.uuid = 'kiambu';
  return bean;
}

@Component({
  imports: [BeansDetailComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<div class="page bq-page" [style.width.px]="width()">
    <app-beans-detail [bean]="bean" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  protected readonly bean = received();
}

describe('BeansDetailComponent as it is drawn', () => {
  const part = new DrawnPart<HostComponent>();

  beforeEach(async () => {
    const usage: BeanUsage = { brews: 12, grams: 200, lastBrewAt: undefined };
    await part.open(HostComponent, [
      { provide: ModalController, useValue: {} },
      { provide: UIHelper, useValue: {} },
      { provide: UIAnalytics, useValue: {} },
      { provide: UIBeanHelper, useValue: {} },
      { provide: BeanMenu, useValue: {} },
      { provide: RoastingMachineStore, useValue: { entries: signal([]) } },
      {
        provide: RoastIndexStore,
        useValue: { index: computed(() => roastIndex([])) },
      },
      { provide: AppClock, useValue: { today: signal(0) } },
      {
        provide: BeanStore,
        useValue: { entries: signal([]), byUuid: signal(new Map()) },
      },
      {
        provide: BeanUsageStore,
        useValue: { usage: signal(new Map([['kiambu', usage]])) },
      },
      {
        provide: SettingsStore,
        useValue: { settings: signal(new Settings()) },
      },
    ]);
  });

  afterEach(() => {
    part.close();
    refreshTextScale(document);
  });

  async function sized(width: number, textSize: number): Promise<void> {
    await part.resize(width, textSize);
    refreshTextScale(document);
    await part.drawn();
  }

  for (const width of [320, 390]) {
    it(`keeps how the bean came into the app within its card at ${width} and 200 %`, async () => {
      await sized(width, 200);
      const end =
        part.place('[data-group="purchase"] .bq-section-body').to - 14;

      expect(part.all('.quiet .part').length).toBe(2);
      for (const source of part.all('.quiet .part')) {
        expect(part.place(source).to).toBeLessThanOrEqual(end);
      }
      expect(part.find('.page').scrollWidth).toBe(width);
    });

    it(`starts the ways on from the bean in line with its groups at ${width} and 200 %`, async () => {
      await sized(width, 200);

      expect(part.place('.way .name').from).toBe(
        part.place('[data-group="purchase"] h3 > span').from,
      );
    });
  }
});
