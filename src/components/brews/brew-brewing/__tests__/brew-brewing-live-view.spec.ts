import type { LiveBrew } from '../../../../app/brew/brew-flow/live-brew';
import { LiveViewHarness } from '../../../../test-utils/live-view-harness';
import { BrewTimerComponent } from '../../../brew-timer/brew-timer.component';
import { BrewBrewingGraphComponent } from '../../brew-brewing-graph/brew-brewing-graph.component';
import { loadUplot } from '../../graph/uplot-renderer';
import { BrewBrewingComponent } from '../brew-brewing.component';

/** The full-screen views of a brew, opened from its form. */
describe('BrewBrewingComponent full-screen views', () => {
  let form: LiveViewHarness;

  beforeAll(() => loadUplot());

  beforeEach(() => (form = new LiveViewHarness()));

  afterEach(() => form.close());

  const inLiveView = (selector: string): HTMLElement =>
    form.liveView.querySelector(selector);

  describe('the live view', () => {
    it('opens with the start of a brew that a device measures', async () => {
      form.settings.bluetooth_scale_maximize_on_start_timer = true;
      await form.open();
      await form.connect();

      await form.press('start');

      expect(form.liveView).not.toBeNull();
    });

    it('shows the readings and the time of the brew', async () => {
      await form.open();
      await form.connect();
      await form.openLiveView();
      expect(inLiveView('[data-value=pressure]').textContent).toBe('–');
      expect(inLiveView('.time .num').textContent).toBe('0:00');

      await form.press('start');
      form.send(8.26, 9);
      await form.setTime(65);

      expect(inLiveView('[data-value=pressure]').textContent).toBe('9.0');
      expect(inLiveView('.time .num').textContent).toBe('1:05');
    });

    it('names who delivers each value before the start', async () => {
      await form.open();
      await form.connect();
      await form.openLiveView();
      expect(inLiveView('.sources').textContent).toBe(
        'BREW_PRESSURE_FLOW: Fake pressure',
      );

      await form.press('start');

      expect(inLiveView('.sources')).toBeNull();
    });

    it('works the brew with its bar and goes back to the form after "Done"', async () => {
      await form.open();
      await form.connect();
      await form.openLiveView();

      inLiveView('[data-action=start]').click();
      await form.settle();
      expect(form.running).toBeTrue();

      inLiveView('[data-action=finish]').click();
      await form.settle();
      expect(form.running).toBeFalse();
      expect(form.liveView).toBeNull();
    });

    it('has the only graph that paints while it covers the form', async () => {
      await form.open();
      await form.connect();
      await form.press('start');

      const enter = form.openLiveViewSlowly();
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
      await form.open();
      await form.openLiveView();
      await form.connect();
      await form.press('start');

      expect(await form.paints(1, 2)).toEqual(['brew-flow']);

      await form.leaveLiveView();
      expect(await form.paints(3, 4)).toEqual(['brew-brewing-graph']);
    });

    it('loses no reading while it comes and goes', async () => {
      await form.open();
      await form.connect();
      await form.press('start');

      form.send(1);
      const enter = form.openLiveViewSlowly();
      form.send(2);
      await Promise.resolve();
      form.send(3);
      enter();
      await Promise.resolve();
      form.send(4);
      await form.settle();
      form.send(5);
      const gone = form.leaveLiveView();
      form.send(6);
      await gone;
      form.send(7);
      await form.settle();
      form.send(8);

      expect(form.recorded()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    });
  });

  describe('the live view of a brew that stops by itself', () => {
    beforeEach(async () => {
      await form.open();
      await form.connect();
      await form.press('start');
      await form.setTime(24);
    });

    it('goes back to the form and says so', async () => {
      await form.openLiveView();
      expect(form.liveView).not.toBeNull();
      form.announced.length = 0;

      await form.stopByItself();

      expect(form.liveView).toBeNull();
      expect(form.announced).toEqual(['LIVE.STOPPED']);
      expect(await form.paints()).toEqual([]);
    });

    it('goes back also when it was still coming in', async () => {
      const enter = form.openLiveViewSlowly();
      await form.settle();
      await form.stopByItself();
      expect(form.liveView).not.toBeNull();

      enter();
      await form.settle();
      await form.settle();

      expect(form.liveView).toBeNull();
      expect(await form.paints()).toEqual([]);
    });

    it('stays while the brew is about to save itself', async () => {
      form.settings.brew_save_automatic_active = true;
      await form.openLiveView();

      await form.stopByItself();
      expect(form.liveView).not.toBeNull();

      await form.cancelSaving();
      expect(form.liveView).toBeNull();
    });

    it('stays when it is opened only then', async () => {
      await form.stopByItself();

      await form.openLiveView();

      expect(form.liveView).not.toBeNull();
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

    const liveBrew = () =>
      form.opened.at(-1).componentProps['brew'] as LiveBrew;

    it('is no component of the form', async () => {
      await form.open();
      await form.connect();
      await form.openLiveView();
      await form.openLargeControls();

      expect(
        form.opened.map(({ componentProps }) => Object.keys(componentProps)),
      ).toEqual([['brew'], ['timer', 'bar']]);
      for (const value of form.opened.flatMap(({ componentProps }) =>
        values(componentProps),
      )) {
        for (const part of [
          BrewBrewingComponent,
          BrewBrewingGraphComponent,
          BrewTimerComponent,
        ]) {
          expect(value).not.toBeInstanceOf(part);
        }
      }
    });

    it('sets the sensor to zero', async () => {
      const updateZero = spyOn(form.sensor, 'updateZero').and.resolveTo();
      await form.open();
      await form.openLiveView();

      inLiveView('.first [role=button]').click();

      expect(updateZero).toHaveBeenCalledTimes(1);
    });

    it('shows and hides the curves of the graph', async () => {
      await form.open();
      await form.connect();
      await form.openLiveView();
      const { graph } = liveBrew();
      const pressure = () =>
        graph.curves().find(({ key }) => key === 'pressure').visible;
      expect(pressure()).toBeTrue();

      graph.toggleCurve('pressure');

      expect(pressure()).toBeFalse();
    });

    it('finds the first drip in the large graph and opens its time', async () => {
      form.showField('coffee_first_drip_time');
      await form.open();
      await form.connect();
      await form.press('start');
      await form.openLiveView();
      const { firstDrip } = liveBrew();
      expect(firstDrip.button()).toBeNull();

      await form.setTime(8);
      await form.press('drip');
      form.send(1, 2);
      await form.settle();
      expect(firstDrip.seconds()).toBe(8);
      expect(firstDrip.button()).toBe('A11Y.GRAPH_MARK_CHANGE');
      expect(firstDrip.locate()).toEqual(
        jasmine.objectContaining({ w: jasmine.any(Number) }),
      );

      firstDrip.correct(new Event('click'));
      await form.settle();
      expect(form.opened.at(-1).id).toBe('datetime-popover');
    });
  });

  describe('the large controls', () => {
    const buttons = (): HTMLElement[] => [
      ...form.largeControls.querySelectorAll<HTMLElement>(
        '#informationContainer ion-button',
      ),
    ];

    /** Ionic hands the name of a button on to the one inside it. */
    const nameOf = (button: HTMLElement): string =>
      button.getAttribute('aria-label') ??
      button.shadowRoot.querySelector('button').getAttribute('aria-label');

    const names = (): string[] =>
      buttons().map((button) => nameOf(button).replace('A11Y.', ''));

    async function tap(name: string): Promise<void> {
      buttons()[names().indexOf(name)].click();
      await form.settle();
    }

    it('start, stop, resume and reset the timer of the brew', async () => {
      await form.open({ sensor: false });
      await form.openLargeControls();
      expect(names()).toEqual(['START_TIMER']);

      await tap('START_TIMER');
      expect(form.running).toBeTrue();
      await form.setTime(12);
      expect(names()).toEqual(['PAUSE_TIMER']);

      await tap('PAUSE_TIMER');
      expect(form.running).toBeFalse();
      expect(names()).toEqual(['RESET_TIMER', 'RESUME_TIMER']);

      await tap('RESUME_TIMER');
      expect(form.running).toBeTrue();

      await tap('PAUSE_TIMER');
      await form.setTime(12);
      await tap('RESET_TIMER');
      expect(form.seconds).toBe(0);
      expect(names()).toEqual(['START_TIMER']);
    });

    it('take the bloom and the first drip time, each once and without a word', async () => {
      form.showField('coffee_blooming_time');
      form.showField('coffee_first_drip_time');
      await form.open({ sensor: false });
      await form.openLargeControls();

      await tap('START_TIMER');
      expect(names()).toEqual([
        'SET_BLOOM_TIME',
        'SET_FIRST_DRIP_TIME',
        'PAUSE_TIMER',
      ]);
      await form.setTime(8);
      await tap('SET_BLOOM_TIME');
      await form.setTime(12);
      await tap('SET_FIRST_DRIP_TIME');

      expect(form.brew.coffee_blooming_time).toBe(8);
      expect(form.brew.coffee_first_drip_time).toBe(12);
      expect(names()).toEqual(['PAUSE_TIMER']);
      expect(form.announced).toEqual([]);
    });
  });
});
