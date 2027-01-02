import { Component, signal, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Settings } from '../../../../classes/settings/settings';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { OverlayStackA11yService } from '../../../../services/a11y/overlay-stack-a11y.service';
import { UILog } from '../../../../services/uiLog';
import { UIToast } from '../../../../services/uiToast';
import { FakeScale } from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { LiveWeightComponent } from '../live-weight.component';

@Component({
  imports: [LiveWeightComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_outline-pill.scss',
  ],
  template: `<div class="page" [style.width.px]="width()">
    <app-live-weight scaleId="S1" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(343);
}

describe('the live weight as it is drawn', () => {
  const part = new DrawnPart<HostComponent>();
  const scale = new FakeScale('S1');

  beforeEach(async () => {
    const settings = new Settings();
    settings.bluetooth_scale_first_drip_threshold = 0.2;
    settings.bluetooth_scale_listening_threshold_active = true;
    settings.bluetooth_scale_listening_threshold_start = 0.5;
    await part.open(HostComponent, [
      { provide: Announcer, useValue: { announce: () => true } },
      {
        provide: OverlayStackA11yService,
        useValue: { pageCovered: signal(false) },
      },
      { provide: UILog, useValue: {} },
      { provide: UIToast, useValue: {} },
      { provide: SettingsStore, useValue: { settings: signal(settings) } },
    ]);
    TestBed.inject(DeviceState).setScale(scale);
    await part.drawn();
  });
  afterEach(() => part.close());

  /** Where the keys and the bar below them stand. */
  async function placesWith(grams: number): Promise<number[]> {
    scale.weightChange.emit({
      actual: grams,
      old: 0,
      smoothed: grams,
      oldSmoothed: 0,
      notMutatedWeight: grams,
      stable: true,
    });
    await part.drawn();
    return [part.place('.keys').top, part.place('.bar').top];
  }

  // The card of phones 320 to 440 wide, and a few wider ones.
  const WIDTHS = [
    ...Array.from({ length: 121 }, (_, more) => 288 + more),
    420,
    432,
    448,
    568,
  ];
  for (const { language, textSize, step } of [
    { language: 'de', textSize: 100, step: 1 },
    { language: 'en', textSize: 100, step: 1 },
    { language: 'de', textSize: 130, step: 8 },
    { language: 'de', textSize: 200, step: 8 },
  ] as const) {
    it(`keeps its buttons and its bar in place as a mark is reached, whatever the weight, in ${language} at ${textSize} %`, async () => {
      await part.speak(language);
      const moved: string[] = [];
      for (const width of WIDTHS.filter((_, index) => index % step === 0)) {
        await part.resize(width, textSize);
        const before = await placesWith(0);
        for (const grams of [18.4, 204.6, -204.6, 1204.6, 12040.6]) {
          const places = await placesWith(grams);
          if (
            places.some((top, index) => Math.abs(top - before[index]) > 0.5)
          ) {
            moved.push(`${grams} g at ${width}`);
          }
        }
      }
      expect(moved).toEqual([]);
    });
  }

  it('keeps a long weight within its card and off what was reached', async () => {
    for (let width = 288; width <= 408; width += 2) {
      await part.resize(width);
      for (const grams of [1204.6, 12040.6]) {
        await placesWith(grams);
        const weight = document.createRange();
        weight.selectNodeContents(part.find('.weight'));
        const end = weight.getBoundingClientRect().right;
        const { left, top } = part.find('.reached').getBoundingClientRect();
        const isBeside = top < part.find('.keys').getBoundingClientRect().top;
        const limit = isBeside
          ? left
          : part.find('.bar').getBoundingClientRect().right;
        expect(end).withContext(`${grams} g at ${width}`).toBeLessThan(limit);
      }
    }
  });
});
