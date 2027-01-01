import { Component, signal, ViewEncapsulation } from '@angular/core';

import { refreshTextScale } from '../../../classes/angular/text-scale';
import { Settings } from '../../../classes/settings/settings';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { DrawnPart } from '../../../test-utils/drawn-part';
import { GreenBeanCardComponent } from '../green-bean-card.component';

const greenBean = (country: string): IGreenBean =>
  ({
    name: 'Yirgacheffe Konga',
    date: '2026-10-02T10:00:00.000Z',
    weight: 3400,
    bean_information: [{ country, region: 'Gedeo', processing: 'Washed' }],
    config: { uuid: 'konga' },
  }) as unknown as IGreenBean;

@Component({
  imports: [GreenBeanCardComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../test-utils/drawn-part.scss',
    '../../../theme/bq-tokens.scss',
    '../../../theme/_bq-blocks.scss',
  ],
  template: `<div class="page bq-page" [style.width.px]="width()">
    <app-green-bean-card
      [greenBean]="greenBean()"
      [roasts]="{ count: 0, green: 0, withoutGreen: 0, last: null }"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(320);
  public readonly greenBean = signal(greenBean('Äthiopien'));
}

describe('GreenBeanCardComponent as it is drawn', () => {
  const part = new DrawnPart<HostComponent>();

  beforeEach(() =>
    part.open(HostComponent, [
      {
        provide: SettingsStore,
        useValue: { settings: signal(new Settings()) },
      },
    ]),
  );
  afterEach(() => {
    part.close();
    refreshTextScale(document);
  });

  for (const country of ['Äthiopien', 'Demokratische Republik Kongo']) {
    for (const size of [100, 130, 160, 200]) {
      it(`begins the country ${country} where the name begins, at ${size} %`, async () => {
        part.host.greenBean.set(greenBean(country));
        await part.resize(320, size);
        refreshTextScale(document);
        await part.drawn();
        const letters = document.createRange();
        letters.selectNodeContents(part.find('.sub .part .piece'));
        const { left } = letters.getBoundingClientRect();
        const sub = part.find('.sub').getBoundingClientRect();

        expect(left).toBeGreaterThanOrEqual(sub.left - 0.5);
        expect(left).toBeLessThanOrEqual(sub.left + 1);
      });
    }
  }
});
