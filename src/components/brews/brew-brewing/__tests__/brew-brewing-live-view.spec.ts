import type { LiveBrew } from '../../../../app/brew/brew-flow/live-brew';
import { weighed } from '../../../../brew-session/__tests__/brew-in-numbers';
import type { BrewSessionDriver } from '../../../../brew-session/__tests__/brew-session-driver';
import {
  aMeticulous,
  SanremoStub,
} from '../../../../brew-session/__tests__/machine-stubs';
import { RecordedScale } from '../../../../brew-session/__tests__/recorded-devices';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { ISettings } from '../../../../interfaces/settings/iSettings';
import { LiveViewHarness } from '../../../../test-utils/live-view-harness';
import { buttonsIn, tap } from '../../../../test-utils/tap';
import { BrewTimerComponent } from '../../../brew-timer/brew-timer.component';
import { BrewBrewingGraphComponent } from '../../brew-brewing-graph/brew-brewing-graph.component';
import { loadUplot } from '../../graph/uplot-renderer';
import { BrewBrewingComponent } from '../brew-brewing.component';

/** The full-screen views of a brew, opened from its form. */
describe('BrewBrewingComponent full-screen views', () => {
  let form: LiveViewHarness;
  let driver: BrewSessionDriver;

  beforeAll(() => loadUplot());

  beforeEach(() => {
    form = new LiveViewHarness();
    ({ driver } = form);
  });

  afterEach(async () => {
    expect(await form.close())
      .withContext('gone wrong unseen')
      .toEqual([]);
  });

  const inLiveView = (selector: string): HTMLElement =>
    form.liveView.querySelector(selector);
  const phase = () => driver.buttons().phase;
  const said = () => driver.result().said;

  describe('the live view', () => {
    it('opens with the start of a brew that a device measures', async () => {
      await form.open();

      await driver.press('start');

      expect(form.liveView).not.toBeNull();
    });

    it('shows the readings and the time of the brew', async () => {
      await form.open();
      await form.openLiveView();
      expect(inLiveView('[data-value=pressure]').textContent).toBe('–');
      expect(inLiveView('.time .num').textContent).toBe('0:00');

      await driver.press('start');
      form.send(8.26, 9);
      await driver.wait(65_000);

      expect(inLiveView('[data-value=pressure]').textContent).toBe('9.0');
      expect(inLiveView('.time .num').textContent).toBe('1:05');
    });

    it('names who delivers each value before the start', async () => {
      await form.open({
        scale: new RecordedScale(),
        machine: new SanremoStub(),
      });
      await form.openLiveView();
      const machine = 'PREPARATION_DEVICE.TYPE.SANREMO_YOU';
      expect(inLiveView('.sources').textContent).toBe(
        [
          'BREW_FLOW_WEIGHT: Fake scale',
          `BREW_PRESSURE_FLOW: ${machine}`,
          `BREW_TEMPERATURE_REALTIME: ${machine}`,
        ].join(' · '),
      );

      await driver.press('start');

      expect(inLiveView('.sources')).toBeNull();
    });

    it('has the time in its place again once the wait for the first weight is stopped in it', async () => {
      await form.open({
        scale: new RecordedScale(),
        settings: { bluetooth_scale_listening_threshold_active: true },
      });
      await form.openLiveView();
      inLiveView('[data-action=waitForScale]').click();
      await driver.wait(3000);
      expect(inLiveView('.time')).toBeNull();

      inLiveView('[data-action=stopWaiting]').click();
      await form.settle();
      expect(inLiveView('.time .num').textContent).toBe('0:00');
    });

    it('works the brew with its bar and goes back to the form after "Done"', async () => {
      await form.open();
      await form.openLiveView();

      inLiveView('[data-action=start]').click();
      await driver.wait(1000);
      expect(phase()).toBe('running');

      inLiveView('[data-action=finish]').click();
      await form.settle();
      expect(phase()).toBe('done');
      expect(form.liveView).toBeNull();
    });

    it('has the only graph that paints while it covers the form', async () => {
      await form.open();
      const enter = form.holdNextView();
      await driver.press('start');
      expect(await form.paints(1, 2))
        .withContext('coming in')
        .toEqual(['brew-brewing-graph']);

      enter();
      expect(await form.paints(3, 4))
        .withContext('open')
        .toEqual(['brew-flow']);

      await form.leaveLiveView();
      expect(await form.paints(5, 6))
        .withContext('gone')
        .toEqual(['brew-brewing-graph']);
    });

    it('has it also when the form finds its devices only under it', async () => {
      // The form sets the scale back before it draws its graph.
      const opened = form.open({ scale: new RecordedScale() });
      await form.openLiveView();
      await opened;
      await driver.press('start');

      expect(await form.paints(1, 2)).toEqual(['brew-flow']);

      await form.leaveLiveView();
      expect(await form.paints(3, 4)).toEqual(['brew-brewing-graph']);
    });

    it('loses no reading while it comes and goes', async () => {
      await form.open();
      const enter = form.holdNextView();
      await driver.press('start');

      form.send(1);
      enter();
      form.send(2);
      await Promise.resolve();
      form.send(3);
      await form.settle();
      form.send(4);
      const gone = form.leaveLiveView();
      form.send(5);
      await gone;
      form.send(6);

      expect(form.recorded()).toEqual([1, 2, 3, 4, 5, 6]);
    });

    it('has the last weight with the next reading of any device when it is opened in the middle', async () => {
      // This one says no more until something is poured again.
      const scale = new RecordedScale('scale', { onlyChanges: true });
      await form.open({
        scale,
        settings: { bluetooth_scale_maximize_on_start_timer: false },
      });
      await driver.press('start');
      scale.put({ brew: 18 });
      await driver.wait(1000);

      await form.openLiveView();
      form.send(9);

      expect(inLiveView('[data-value=weight]').textContent).toBe('18.0');
      expect(inLiveView('[data-value=pressure]').textContent).toBe('9.0');
    });
  });

  describe('the live view of a brew on a scale', () => {
    /** Faster and faster, so no weight has the flow of the one before. */
    const POUR = weighed(10, (second) => 2 * second ** 2);
    let scale: RecordedScale;

    /** The weight and the flow of each reading in half a second, as they are shown and as they are recorded. */
    async function pourFrom(second: number): Promise<void> {
      for (let ms = second * 1000; ms < second * 1000 + 500; ms += 100) {
        await driver.play(POUR, { from: ms, to: ms + 100 });
        const { weight, realtimeFlow } = driver.result().flow;
        const shown = (value: string) =>
          Number(inLiveView(`[data-value=${value}]`).textContent);
        expect(shown('weight')).toBe(weight.at(-1).actual_weight);
        expect(
          Math.abs(shown('flow') - realtimeFlow.at(-1).flow_value),
        ).toBeLessThan(0.06);
        expect(realtimeFlow.at(-1).flow_value - realtimeFlow.at(-2).flow_value)
          .withContext('another flow than the one before')
          .toBeGreaterThan(0.12);
      }
    }

    beforeEach(async () => {
      scale = new RecordedScale();
      await form.open({
        style: PREPARATION_STYLE_TYPE.POUR_OVER,
        pressure: undefined,
        scale,
      });
      await driver.press('start');
      await driver.play(POUR, { to: 3000 });
    });

    it('shows each weight with the flow that it makes', () => pourFrom(3));

    it('shows it so after a pause', async () => {
      await driver.press('finish');
      await driver.press('resume');
      await form.settle();
      await driver.play(POUR, { from: 3000, to: 5000 });
      await pourFrom(5);
    });

    it('shows it so once the scale is back', async () => {
      await driver.disconnectScale();
      await driver.connectScale(scale.connectedAgain());
      await driver.play(POUR, { from: 3000, to: 6000 });
      await pourFrom(6);
    });
  });

  describe('the live view of a brew that stops by itself', () => {
    const settings = {
      pressure_threshold_stop_shot_active: true,
      pressure_threshold_stop_shot_bar: 1.5,
    };

    /** The pressure is gone after twelve seconds, which ends an espresso without a scale. */
    async function brewToItsEnd(): Promise<void> {
      form.send(9);
      await driver.wait(12_000);
      form.send(0);
      await form.settle();
      expect(phase()).toBe('done');
    }

    it('goes back to the form and says so', async () => {
      await form.open({ settings });
      await driver.press('start');
      expect(form.liveView).not.toBeNull();

      await brewToItsEnd();

      expect(form.liveView).toBeNull();
      expect(said()).toEqual(['LIVE.STARTED', 'LIVE.STOPPED']);
      expect(await form.paints()).toEqual([]);
    });

    it('goes back also when it was still coming in', async () => {
      await form.open({ settings });
      const enter = form.holdNextView();
      await driver.press('start');
      await brewToItsEnd();
      expect(form.liveView).not.toBeNull();

      enter();
      await form.settle();

      expect(form.liveView).toBeNull();
      expect(await form.paints()).toEqual([]);
    });

    it('stays while the brew is about to save itself', async () => {
      await form.open({
        settings: { ...settings, brew_save_automatic_active: true },
      });
      await driver.press('start');

      await brewToItsEnd();
      expect(form.liveView).not.toBeNull();

      await driver.answerSaveCountdown('cancel');
      expect(form.liveView).toBeNull();
    });

    it('stays when the brew goes on during the countdown', async () => {
      await form.open({
        settings: { ...settings, brew_save_automatic_active: true },
      });
      await driver.press('start');
      await brewToItsEnd();

      inLiveView('[data-action=resume]').click();
      await form.settle();

      expect(phase()).toBe('running');
      expect(form.liveView).not.toBeNull();
      expect(form.shown.length).toBe(1);
    });

    it('stays when it is opened only then', async () => {
      await form.open({
        settings: {
          ...settings,
          bluetooth_scale_maximize_on_start_timer: false,
        },
      });
      await driver.press('start');
      await brewToItsEnd();

      await form.openLiveView();

      expect(form.liveView).not.toBeNull();
    });

    it('stays when it is opened after "Done", and the machine ends its shot only then', async () => {
      const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      await form.open({
        pressure: undefined,
        machine,
        settings: {
          ...settings,
          bluetooth_scale_maximize_on_start_timer: false,
        },
      });
      await driver.press(driver.buttons().main);
      machine.pressProgram(1);
      await driver.wait(15_000);
      await driver.press('finish');
      await form.openLiveView();

      machine.endShot();
      await driver.wait(1000);

      expect(form.liveView).not.toBeNull();
      expect(said()).toEqual([]);
    });

    it('stays in the barista mode, which goes on with the next shot', async () => {
      const machine = new SanremoStub();
      await form.open({
        mode: 'barista',
        pressure: undefined,
        scale: new RecordedScale(),
        machine,
      });
      machine.pressProgram(1);
      await driver.wait(3000);
      await form.openFromRecording();
      expect(inLiveView('.time .num').textContent).not.toBe('0:00');

      machine.endShot();
      await driver.wait(3000);

      expect(inLiveView('.time .num').textContent).toBe('0:00');
    });
  });

  describe('the live view of a brew that goes on after a stop', () => {
    let scale: RecordedScale;

    beforeEach(() => (scale = new RecordedScale()));

    const openOnScale = (settings: Partial<ISettings> = {}) =>
      form.open({
        style: PREPARATION_STYLE_TYPE.POUR_OVER,
        pressure: undefined,
        scale,
        settings,
      });

    /** The one button of the scale, which starts, pauses and resumes. */
    async function pressScale(): Promise<void> {
      scale.pressButton(null);
      await driver.wait(1000);
    }

    it('comes back when the scale paused the brew and resumes it', async () => {
      await openOnScale();
      await pressScale();
      expect(form.liveView).not.toBeNull();

      await pressScale();
      expect(phase()).toBe('done');
      expect(form.liveView).toBeNull();

      await pressScale();
      expect(phase()).toBe('running');
      expect(form.liveView).not.toBeNull();
      expect(said()).toEqual(['LIVE.STARTED', 'LIVE.STOPPED', 'LIVE.STARTED']);
    });

    it('comes back when the brew goes on with the bar of the form', async () => {
      await openOnScale();
      await pressScale();
      await pressScale();

      await driver.press('resume');

      expect(form.liveView).not.toBeNull();
    });

    it('stays away when it was "Done" that led to the form', async () => {
      await openOnScale();
      await driver.press('start');
      inLiveView('[data-action=finish]').click();
      await form.settle();

      await driver.press('resume');

      expect(phase()).toBe('running');
      expect(form.liveView).toBeNull();
    });

    it('stays away from the next brew', async () => {
      await openOnScale({ bluetooth_scale_maximize_on_start_timer: false });
      await form.openLiveView();
      await pressScale();
      await pressScale();
      expect(form.liveView).toBeNull();

      await driver.press('reset');
      await driver.press('start');
      await driver.press('finish');
      await driver.press('resume');

      expect(phase()).toBe('running');
      expect(form.liveView).toBeNull();
    });
  });

  describe('what the form hands its views', () => {
    /** The values in `given`, also those of the objects made for it. */
    const values = (given: object): unknown[] =>
      Object.values(given).flatMap((value: unknown) =>
        value && Object.getPrototypeOf(value) === Object.prototype
          ? values(value as object)
          : [value],
      );

    /** What the view opened last was given. */
    const given = () => form.shown.at(-1).componentProps;
    const liveBrew = () => given()['brew'] as LiveBrew;

    /** Neither the form nor its graph or timer, wherever it stands in what was given. */
    function expectNoPartOfTheForm(): void {
      for (const value of values(given())) {
        for (const part of [
          BrewBrewingComponent,
          BrewBrewingGraphComponent,
          BrewTimerComponent,
        ]) {
          expect(value).not.toBeInstanceOf(part);
        }
      }
    }

    it('is no component of the form for the live view', async () => {
      await form.open();
      await form.openLiveView();

      expect(Object.keys(given())).toEqual(['brew']);
      expectNoPartOfTheForm();
    });

    it('is no component of the form for the large controls', async () => {
      await form.open({ pressure: undefined });
      await form.openLargeControls();

      expect(Object.keys(given())).toEqual(['timer', 'bar']);
      expectNoPartOfTheForm();
    });

    it('sets the sensor to zero', async () => {
      await form.open();
      await form.openLiveView();
      expect(form.sensor.commands).toEqual(['ZERO', 'ENABLE']);

      inLiveView('.first [role=button]').click();

      expect(form.sensor.commands).toEqual(['ZERO', 'ENABLE', 'ZERO']);
    });

    it('sets the sensor to zero also while a stored brew is edited, which leaves it alone otherwise', async () => {
      await form.open({ mode: 'edit' });
      await form.openLiveView();
      expect(form.sensor.commands).toEqual([]);

      inLiveView('.first [role=button]').click();

      expect(form.sensor.commands).toEqual(['ZERO']);
    });

    it('shows and hides the curves of the graph', async () => {
      await form.open();
      await form.openLiveView();
      const { graph } = liveBrew();
      const pressure = () =>
        graph.curves().find(({ key }) => key === 'pressure').visible;
      expect(pressure()).toBeTrue();

      graph.toggleCurve('pressure');

      expect(pressure()).toBeFalse();
    });

    it('finds the first drip in the large graph and opens its time', async () => {
      await form.open();
      await driver.press('start');
      const { firstDrip } = liveBrew();
      expect(firstDrip.button()).toBeNull();

      form.send(1);
      await driver.wait(8000);
      inLiveView('[data-action=drip]').click();
      await form.settle();
      expect(firstDrip.seconds()).toBe(8);
      expect(firstDrip.button()).toBe('A11Y.GRAPH_MARK_CHANGE');
      expect(firstDrip.locate()).toEqual(
        jasmine.objectContaining({ w: jasmine.any(Number) }),
      );

      firstDrip.correct(new Event('click'));
      await form.settle();
      expect(form.shown.at(-1).id).toBe('datetime-popover');
    });
  });

  describe('the large controls', () => {
    const openWith = async (setup: Parameters<typeof form.open>[0] = {}) => {
      await form.open({ pressure: undefined, ...setup });
      await form.openLargeControls();
    };

    const controls = (): HTMLElement =>
      form.largeControls.querySelector('#informationContainer');
    const names = (): string[] =>
      buttonsIn(controls()).map(({ name }) => name.replace('A11Y.', ''));

    async function tapControl(name: string): Promise<void> {
      tap(controls(), `A11Y.${name}`);
      await form.settle();
    }

    it('start, stop, resume and reset the timer of the brew', async () => {
      await openWith();
      const takes = ['SET_BLOOM_TIME', 'SET_FIRST_DRIP_TIME'];
      expect(names()).toEqual(['START_TIMER']);

      await tapControl('START_TIMER');
      expect(phase()).toBe('running');
      await driver.wait(12_000);
      expect(names()).toEqual([...takes, 'PAUSE_TIMER']);

      await tapControl('PAUSE_TIMER');
      expect(phase()).toBe('done');
      expect(names()).toEqual(['RESET_TIMER', 'RESUME_TIMER']);

      await tapControl('RESUME_TIMER');
      expect(phase()).toBe('running');

      await tapControl('PAUSE_TIMER');
      await tapControl('RESET_TIMER');
      expect(driver.result().brew.brew_time).toBe(0);
      expect(names()).toEqual(['START_TIMER']);
    });

    it('wait for a machine that is found only while they are open, and take that back', async () => {
      await openWith({
        machine: Object.assign(aMeticulous({ chosen: false }), {
          connectsAfter: 3000,
        }),
        unanswered: true,
      });
      await tapControl('START_TIMER');
      expect(driver.state().phase).toBe('before');
      expect(driver.result().messages).toEqual([
        jasmine.stringContaining('BREW_BAR.LOOKING_FOR_MACHINE'),
      ]);

      await driver.wait(4000);
      await tapControl('START_TIMER');
      expect(driver.state()).toEqual({ phase: 'waiting', for: 'machine' });

      await tapControl('PAUSE_TIMER');
      expect(driver.state().phase).toBe('before');
      expect(names()).toEqual(['START_TIMER']);
    });

    it('take the bloom and the first drip time, each once and without a word', async () => {
      await openWith();
      await tapControl('START_TIMER');
      await driver.wait(8000);
      await tapControl('SET_BLOOM_TIME');
      await driver.wait(4000);
      await tapControl('SET_FIRST_DRIP_TIME');

      const { brew } = driver.result();
      expect(brew.coffee_blooming_time).toBe(8);
      expect(brew.coffee_first_drip_time).toBe(12);
      expect(names()).toEqual(['PAUSE_TIMER']);
      expect(said()).toEqual([]);
    });
  });
});
