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

  async function keysWith(grams: number): Promise<number> {
    scale.weightChange.emit({
      actual: grams,
      old: 0,
      smoothed: grams,
      oldSmoothed: 0,
      notMutatedWeight: grams,
      stable: true,
    });
    await part.drawn();
    return part.place('.keys').top;
  }

  // The card of phones 320 to 440 wide.
  for (const language of ['de', 'en'] as const) {
    it(`keeps its buttons in place as a mark is reached, whatever the weight, in ${language}`, async () => {
      await part.speak(language);
      const moved: string[] = [];
      for (let width = 288; width <= 408; width++) {
        await part.resize(width);
        const before = await keysWith(0);
        for (const grams of [18.4, 204.6, -204.6, 1204.6, 12040.6]) {
          if (Math.abs((await keysWith(grams)) - before) > 0.5) {
            moved.push(`${grams} g at ${width}`);
          }
        }
      }
      expect(moved).toEqual([]);
    });
  }
});
