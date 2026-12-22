import { LiveViewHarness } from '../../../../test-utils/live-view-harness';
import { loadUplot } from '../../graph/uplot-renderer';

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
