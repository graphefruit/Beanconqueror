import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Announcer } from '../../../../services/a11y/announcer.service';
import { OverlayStackA11yService } from '../../../../services/a11y/overlay-stack-a11y.service';
import { UIToast } from '../../../../services/uiToast';
import { FakeScale } from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import { SectionHarness } from '../../../../test-utils/settings-section-harness';
import { LiveWeightComponent } from '../live-weight.component';

/** A scale with something on it. */
class LoadedScale extends FakeScale {
  private grams = 0;

  public override getWeight(): number {
    return this.grams;
  }

  public weigh(grams: number): void {
    const old = this.grams;
    this.grams = grams;
    this.weightChange.emit({
      actual: grams,
      old,
      smoothed: grams,
      oldSmoothed: old,
      notMutatedWeight: grams,
      stable: true,
    });
  }
}

describe('LiveWeightComponent', () => {
  let harness: SectionHarness<LiveWeightComponent>;
  let announce: jasmine.Spy;
  let pageCovered: WritableSignal<boolean>;
  let outlet: HTMLElement;
  let scale: LoadedScale;

  beforeEach(async () => {
    // A screen reader says numbers in the language of the device.
    spyOnProperty(navigator, 'language').and.returnValue('en-US');
    announce = jasmine.createSpy('announce').and.returnValue(true);
    pageCovered = signal(false);
    harness = new SectionHarness(LiveWeightComponent, [
      { provide: Announcer, useValue: { announce } },
      { provide: OverlayStackA11yService, useValue: { pageCovered } },
      { provide: UIToast, useValue: {} },
    ]);
    harness.configure();
    harness.given({
      bluetooth_scale_first_drip_threshold: 0.2,
      bluetooth_scale_listening_threshold_active: false,
    });
    harness.inputs = { scaleId: 'S1' };
    await harness.render();
    // The page of the scale, in the outlet of the tabs.
    outlet = document.createElement('ion-router-outlet');
    harness.element.replaceWith(outlet);
    outlet.append(harness.element);
    scale = new LoadedScale('S1');
    TestBed.inject(DeviceState).setScale(scale);
    await harness.settle();
  });

  afterEach(() => outlet.remove());

  /** Ionic tells a page that it comes or goes, and only the page: the events do not bubble. */
  async function tell(...events: string[]): Promise<void> {
    for (const event of events) {
      harness.element.dispatchEvent(new CustomEvent(event));
    }
    await harness.settle();
  }

  async function weigh(...weights: number[]): Promise<void> {
    weights.forEach((grams) => scale.weigh(grams));
    await harness.settle();
  }

  const shown = (part: string) =>
    harness.element
      .querySelector(part)
      ?.textContent.replace(/\s+/g, ' ')
      .trim();
  const buttons = () =>
    [...harness.element.querySelectorAll('button')].map((button) =>
      button.textContent.trim(),
    );

  it('says nothing and stops listening while another tab is in front, and shows the weight again on coming back', async () => {
    await tell('ionViewWillLeave', 'ionViewDidLeave');
    expect(scale.weightChange.observed).toBeFalse();
    await weigh(0.5, 120, 250);
    expect(announce).not.toHaveBeenCalled();

    await tell('ionViewWillEnter', 'ionViewDidEnter');
    expect(shown('.weight')).toBe('250.0 g');
    expect(shown('.reached')).toBe('First drip detected from 0.2 g');
    await weigh(250.1);
    // It was reached while nobody could see the page.
    expect(announce).not.toHaveBeenCalled();

    await weigh(0, 0.5);
    expect(announce).toHaveBeenCalledOnceWith(
      'First drip detected from 0.2\u00a0g',
    );
  });

  it('says nothing while a dialog such as the brew form lies over its page', async () => {
    pageCovered.set(true);
    await harness.settle();
    expect(scale.weightChange.observed).toBeFalse();
    await weigh(0.5, 250);

    pageCovered.set(false);
    await harness.settle();
    expect(shown('.weight')).toBe('250.0 g');
    expect(announce).not.toHaveBeenCalled();
  });

  it('goes on when the user begins to swipe back and lets go', async () => {
    await tell('ionViewWillLeave');
    await weigh(0.5);

    expect(shown('.weight')).toBe('0.5 g');
    expect(announce).toHaveBeenCalledOnceWith(
      'First drip detected from 0.2\u00a0g',
    );
  });

  it('offers to tare only a scale that can be tared', async () => {
    expect(buttons()).toEqual(['Tare scale', 'Announce']);

    const untareable = new LoadedScale('S1');
    untareable.supportsTaring = false;
    TestBed.inject(DeviceState).setScale(untareable);
    await harness.settle();

    expect(shown('.weight')).toBe('0.0 g');
    expect(buttons()).toEqual(['Announce']);
  });

  it('shows and tares no other scale than its own', async () => {
    const other = new LoadedScale('S2');
    other.weigh(18.4);
    const tare = spyOn(other, 'tare');
    TestBed.inject(DeviceState).setScale(other);
    await harness.settle();

    expect(shown('.weight')).toBeUndefined();
    expect(shown('.hint')).toContain('When the scale is connected');
    await harness.component.tare();
    expect(tare).not.toHaveBeenCalled();
    expect(other.weightChange.observed).toBeFalse();
  });

  for (const [width, percent] of [
    [288, 100],
    [328, 100],
    [358, 100],
    [600, 100],
    [288, 200],
    [358, 200],
  ]) {
    it(`keeps its buttons in place whatever the scale weighs, ${width} wide at ${percent} %`, async () => {
      document.documentElement.style.fontSize = `${percent}%`;
      harness.element.style.cssText = `display: block; width: ${width}px; padding: 16px; box-sizing: border-box`;
      const tops = new Set<number>();
      for (const grams of [0, 0.3, 18.4, 204.6, 1204.6, -0.3, 0]) {
        await weigh(grams);
        tops.add(
          harness.element.querySelector('.keys').getBoundingClientRect().top,
        );
        expect(harness.element.scrollWidth).toBeLessThanOrEqual(width);
      }
      document.documentElement.style.fontSize = '';
      expect(tops.size).toBe(1);
    });
  }

  it('shows a weight of four digits and one below zero whole at 320, what was reached below it', async () => {
    harness.element.style.cssText =
      'display: block; width: 288px; --bq-space-2: 8px';
    await weigh(1204.6);
    const box = (part: string) =>
      harness.element.querySelector(part).getBoundingClientRect();
    expect(shown('.weight')).toBe('1,204.6 g');
    expect(box('.weight').right).toBeLessThanOrEqual(box('.top').right);
    expect(box('.reached').top).toBeGreaterThanOrEqual(box('.weight').bottom);
    // Clear of the buttons, too.
    expect(box('.reached').top).toBe(box('.keys').bottom + 8);

    await weigh(-0.3);
    expect(shown('.weight').replace('\u2212', '-')).toBe('-0.3 g');
    expect(
      harness.element.querySelector<HTMLElement>('.fill').style.width,
    ).toBe('0%');
    expect(shown('.reached')).toBe('');
  });
});
