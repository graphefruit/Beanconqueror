import {
  afterEveryRender,
  ChangeDetectionStrategy,
  Component,
  inject,
  NgZone,
  provideZonelessChangeDetection,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { READING_INTERVAL_MS } from '../device-reading-rules';
import { DeviceState } from '../device-state';
import {
  FakePressure,
  FakeRefractometer,
  FakeScale,
  FakeThermometer,
} from './fake-devices';

describe('DeviceState', () => {
  let state: DeviceState;

  beforeEach(() => {
    TestBed.resetTestingModule();
    state = TestBed.inject(DeviceState);
  });

  describe('with a clock', () => {
    beforeEach(() => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date('2026-11-28T10:00:00Z'));
    });

    afterEach(() => jasmine.clock().uninstall());

    it('shows which devices are connected', () => {
      expect(state.scaleConnected()).toBeFalse();
      expect(state.pressureConnected()).toBeFalse();
      expect(state.temperatureConnected()).toBeFalse();
      expect(state.refractometerConnected()).toBeFalse();

      const scale = new FakeScale();
      state.setScale(scale);
      state.setPressureDevice(new FakePressure());
      state.setTemperatureDevice(new FakeThermometer());
      state.setRefractometerDevice(new FakeRefractometer());

      expect(state.scale()).toBe(scale);
      expect(state.scaleConnected()).toBeTrue();
      expect(state.pressureConnected()).toBeTrue();
      expect(state.temperatureConnected()).toBeTrue();
      expect(state.refractometerConnected()).toBeTrue();

      state.setScale(null);
      expect(state.scaleConnected()).toBeFalse();
      expect(state.pressureConnected()).toBeTrue();
    });

    it('shows the first weight at once and the last one of a burst after the interval', () => {
      const scale = new FakeScale();
      state.setScale(scale);
      expect(state.weight()).toBeNull();

      scale.send(1.2);
      expect(state.weight()).toEqual({ actual: 1.2, stable: false });
      expect(state.flow()).toEqual(
        jasmine.objectContaining({ actual: 1.2, time: Date.now() }),
      );

      jasmine.clock().tick(10);
      scale.send(1.5);
      jasmine.clock().tick(10);
      scale.send(1.9, true);
      expect(state.weight()).toEqual({ actual: 1.2, stable: false });

      jasmine.clock().tick(READING_INTERVAL_MS - 20);
      expect(state.weight()).toEqual({ actual: 1.9, stable: true });
      expect(state.flow()?.actual).toBe(1.9);
    });

    it('takes the doubled weight the scale reports', () => {
      const scale = new FakeScale();
      scale.setDoubleWeight(true);
      state.setScale(scale);
      scale.send(9);
      expect(state.weight()?.actual).toBe(18);
    });

    it('drops the readings of a scale that went away or was replaced', () => {
      const first = new FakeScale('first');
      state.setScale(first);
      first.send(3);
      jasmine.clock().tick(10);
      first.send(4);

      const second = new FakeScale('second');
      state.setScale(second);
      expect(state.weight()).toBeNull();
      expect(state.flow()).toBeNull();
      expect(first.weightChange.observed).toBeFalse();
      expect(first.flowChange.observed).toBeFalse();

      // The pending reading of the first scale does not follow.
      jasmine.clock().tick(READING_INTERVAL_MS);
      expect(state.weight()).toBeNull();

      second.send(7);
      expect(state.weight()?.actual).toBe(7);

      state.setScale(null);
      expect(state.weight()).toBeNull();
      expect(second.weightChange.observed).toBeFalse();
    });

    it('shows pressure and temperature, and drops them on disconnect', () => {
      const pressure = new FakePressure();
      const thermometer = new FakeThermometer();
      state.setPressureDevice(pressure);
      state.setTemperatureDevice(thermometer);

      pressure.send(8.75);
      thermometer.send(93.4);
      expect(state.pressure()).toBe(8.75);
      expect(state.temperature()).toBe(93.4);

      jasmine.clock().tick(READING_INTERVAL_MS);
      pressure.send(9.1);
      expect(state.pressure()).toBe(9.1);

      state.setPressureDevice(null);
      state.setTemperatureDevice(null);
      expect(state.pressure()).toBeNull();
      expect(state.temperature()).toBeNull();
      expect(pressure.pressureChange.observed).toBeFalse();
      expect(thermometer.temperatureChange.observed).toBeFalse();
    });

    it('shows each refractometer result', () => {
      const refractometer = new FakeRefractometer();
      state.setRefractometerDevice(refractometer);
      expect(state.refractometer()).toBeNull();

      refractometer.send(1.35, 24.5);
      expect(state.refractometer()).toEqual({ tds: 1.35, temp: 24.5 });
      refractometer.send(1.41, 24.1);
      expect(state.refractometer()).toEqual({ tds: 1.41, temp: 24.1 });

      state.setRefractometerDevice(null);
      expect(state.refractometer()).toBeNull();
      expect(refractometer.resultEvent.observed).toBeFalse();
    });

    it('waits for the interval outside of the Angular zone', () => {
      const zone = TestBed.inject(NgZone);
      const outside = spyOn(zone, 'runOutsideAngular').and.callThrough();
      const scale = new FakeScale();
      state.setScale(scale);
      scale.send(1);
      expect(outside).not.toHaveBeenCalled();
      scale.send(2);
      expect(outside).toHaveBeenCalled();
    });
  });

  describe('rendering', () => {
    @Component({
      template: '<span>{{ state.weight()?.actual }}</span>',
      changeDetection: ChangeDetectionStrategy.OnPush,
    })
    class WeightViewComponent {
      public readonly state = inject(DeviceState);
      public renders = 0;

      public constructor() {
        afterEveryRender(() => this.renders++);
      }
    }

    beforeEach(() => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [provideZonelessChangeDetection()],
      });
      state = TestBed.inject(DeviceState);
    });

    async function rendered(): Promise<{
      view: WeightViewComponent;
      text: () => string;
    }> {
      const fixture = TestBed.createComponent(WeightViewComponent);
      fixture.autoDetectChanges();
      await fixture.whenStable();
      return {
        view: fixture.componentInstance,
        text: () => (fixture.nativeElement as HTMLElement).textContent.trim(),
      };
    }

    /** A notification every 5 ms, as a fast scale sends them. */
    async function sendEvery5ms(
      scale: FakeScale,
      weights: number[],
    ): Promise<void> {
      for (const weight of weights) {
        scale.send(weight);
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      await new Promise((resolve) =>
        setTimeout(resolve, READING_INTERVAL_MS + 20),
      );
    }

    it('renders a fast scale at most once per interval and ends on its last weight', async () => {
      const scale = new FakeScale();
      state.setScale(scale);
      const { view, text } = await rendered();
      const before = view.renders;
      const started = Date.now();

      await sendEvery5ms(
        scale,
        Array.from({ length: 60 }, (_, index) => index / 10),
      );

      const intervals = (Date.now() - started) / READING_INTERVAL_MS;
      const renders = view.renders - before;
      expect(renders).toBeGreaterThan(0);
      expect(renders).toBeLessThanOrEqual(Math.ceil(intervals) + 1);
      expect(renders).toBeLessThan(60 / 2);
      expect(text()).toBe('5.9');
    });

    it('does not render again while the scale repeats its weight', async () => {
      const scale = new FakeScale();
      state.setScale(scale);
      const { view, text } = await rendered();
      const before = view.renders;

      await sendEvery5ms(scale, Array<number>(40).fill(18.5));

      expect(view.renders - before).toBe(1);
      expect(text()).toBe('18.5');
    });

    it('renders nothing for readings no template reads', async () => {
      const pressure = new FakePressure();
      state.setPressureDevice(pressure);
      const { view } = await rendered();
      const before = view.renders;

      for (let bar = 1; bar <= 5; bar++) {
        pressure.send(bar);
        await new Promise((resolve) =>
          setTimeout(resolve, READING_INTERVAL_MS + 5),
        );
      }

      expect(state.pressure()).toBe(5);
      expect(view.renders).toBe(before);
    });
  });
});
