import { TestBed } from '@angular/core/testing';

import type { BrewReading } from '../../../../brew-session/brew-session';
import {
  kitchen,
  settings,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { FakeScale } from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { useScreen } from '../../../../test-utils/screen-size';
import { sourcesWith } from '../../../../test-utils/sources-with';
import { tap } from '../../../../test-utils/tap';
import { BrewEntryEditor } from '../brew-entry-editor';
import { BrewFormActions } from '../brew-form-actions';
import { BrewNewPage } from '../brew-new.page';
import { OpenedForm } from './opened-form';

describe('the form of a brew', () => {
  let form: OpenedForm<BrewNewPage>;

  beforeEach(() => {
    runFramesAtOnce();
    form = new OpenedForm(BrewNewPage, {});
  });

  afterEach(() => form.close());

  const cards = () =>
    [...form.find('.cards').children].map(({ tagName }) =>
      tagName.toLowerCase().replace('app-', ''),
    );
  const bar = () => form.find('app-brew-bar');

  it('has head, plate and bar at once, and says that it is busy until its cards stand', async () => {
    await form.drawn();
    expect(form.all('app-form-head, app-brew-plate, app-brew-bar').length).toBe(
      3,
    );

    await form.filled();
    expect(form.isBusy()).toBeFalse();
    expect(cards().length).toBeGreaterThan(3);
  });

  it('has a card for the beans of a blend and one for what the devices send', async () => {
    await form.filled();
    form.get(BrewEntryEditor).addBean('brazil');
    const devices = TestBed.inject(DeviceState);
    devices.setScale(new FakeScale('mine'));
    form.session.sources.set(sourcesWith({ scale: true }));
    await form.drawn();

    expect(cards()).toEqual(
      jasmine.arrayContaining(['beans-card', 'measuring-card']),
    );
    expect(form.find('app-beans-card').textContent).toContain('brazil');
    expect(form.find('app-readings').textContent).toContain('connected');

    tap(form.find('app-measuring-card'), 'Live');
    await form.drawn();
    expect(form.find('app-live-view').inert).toBeFalse();
    devices.setScale(null);
  });

  describe('the card of the devices', () => {
    const card = () => form.find('app-measuring-card');
    /** What is measured goes into the page with the next frame. */
    const framed = async () => {
      await form.drawn();
      await new Promise((resolve) => requestAnimationFrame(resolve));
    };

    beforeEach(async () => {
      TestBed.inject(DeviceState).setScale(new FakeScale('mine'));
      form.session.sources.set(sourcesWith({ scale: true }));
      await form.filled();
    });

    afterEach(() => TestBed.inject(DeviceState).setScale(null));

    it('leads into the live view before the shot, and has the values alone in it', async () => {
      expect(card().querySelectorAll('.lead-on').length).toBe(1);
      form.session.start();
      await form.drawn();
      expect(card().querySelectorAll('.lead-on').length).toBe(0);
      expect(card().querySelectorAll('app-readings li').length).toBe(1);
    });

    it('shows the weight that the brew has taken while the scale is ignored', async () => {
      form.session.start();
      form.session.send({ weight: 24.4 });
      form.session.ignoreWeight(true);
      form.session.send({ weight: 462 });
      await framed();
      expect(card().textContent).toContain('24.4');
      expect(card().textContent).not.toContain('462');
    });

    it('is left alone while the live view lies over it, and is up to date as that closes', async () => {
      form.get(BrewFormActions).run({ do: 'live' });
      await form.drawn();
      let changes = 0;
      const watch = new MutationObserver((some) => (changes += some.length));
      watch.observe(card(), {
        attributes: true,
        childList: true,
        characterData: true,
        subtree: true,
      });
      form.session.start();
      for (let grams = 0; grams < 100; grams++) {
        form.session.send({ weight: grams });
      }
      await framed();
      expect(changes).toBe(0);
      watch.disconnect();

      tap(form.find('app-live-view'), 'Back to the brew');
      await framed();
      expect(card().textContent).toContain('99.0');
    });
  });

  it('plays a shot with its bar: what stands above changes with it', async () => {
    await form.filled();
    const before = cards();
    expect(form.all('app-form-head app-head-save button').length).toBe(1);

    tap(bar(), 'Start timer');
    expect(form.session.pressed).toEqual(['start']);
    form.session.start();
    await form.drawn();

    // It cannot be saved while it runs, neither above nor below.
    expect(form.all('app-form-head app-head-save button').length).toBe(0);
    tap(bar(), 'Done');
    form.session.stop();
    await form.drawn();

    expect(form.session.pressed).toEqual(['start', 'finish']);
    expect(form.all('app-result-plate').length).toBe(1);
    expect(form.all('app-brew-plate').length).toBe(0);
    expect(cards()).not.toEqual(before);
    expect(cards()[0]).toBe('rating-card');
  });

  it('counts a number that is still being typed before any key', async () => {
    await form.filled();
    const field = document.createElement('input');
    field.addEventListener('blur', () =>
      form
        .get(BrewFormActions)
        .run({ do: 'enter', field: 'grind_weight', text: field.value }),
    );
    form.find('app-brew-plate').append(field);
    field.value = '18,5';
    field.focus();

    tap(form.find('app-form-head'), 'Brew options');

    expect(form.brew.entry().draft.values.grind_weight).toBe(18.5);
  });

  it('counts it also for a brew that a device begins', async () => {
    await form.filled();
    const field = document.createElement('input');
    field.addEventListener('blur', () =>
      form
        .get(BrewFormActions)
        .run({ do: 'enter', field: 'coffee_blooming_time', text: '5' }),
    );
    form.find('app-brew-plate').append(field);
    field.focus();

    form.session.start('scaleWeight');

    // It was meant for the brew that begins, so nobody is asked for it any more.
    expect(form.brew.plan().wants.bloom).toBeFalse();
    expect(form.brew.entry().corrected).toEqual({});
  });

  it('keeps the focus on the main key of a foot that is so high that it scrolls with the paper', async () => {
    const large = document.createElement('style');
    large.textContent = 'app-form-foot { min-height: 60vh; }';
    form.element.append(large);
    await form.filled();
    const isInPaper = () => form.all('.paper app-form-foot').length === 1;
    const main = () => form.find('app-form-foot .main');
    expect(isInPaper()).toBeTrue();
    main().focus();

    // From the tap on "Start" on it stands below the paper, and goes back with the end of the shot.
    form.session.start();
    await form.drawn();
    expect(isInPaper()).toBeFalse();
    expect(document.activeElement).toBe(main());

    form.session.stop();
    await form.drawn();
    expect(isInPaper()).toBeTrue();
    expect(document.activeElement).toBe(main());

    const elsewhere = form.find('h1');
    elsewhere.focus();
    form.session.start();
    await form.drawn();
    expect(document.activeElement).toBe(elsewhere);
  });

  it('opens the live view over itself and leads back', async () => {
    await form.filled();

    form.get(BrewFormActions).run({ do: 'live' });
    await form.drawn();
    expect(form.find('app-live-view').inert).toBeFalse();
    await form.settled();
    expect(form.find('ion-content').inert).toBeTrue();
    expect(form.find('ion-header').inert).toBeTrue();
    expect(form.find('app-form-foot').closest('[inert]')).toBeNull();

    tap(form.find('app-live-view'), 'Back to the brew');
    await form.drawn();
    expect(form.find('app-live-view').inert).toBeTrue();
    expect(form.find('ion-content').inert).toBeFalse();
  });

  it('leaves title, paper and bar where they are while the live view lies over the first two', async () => {
    form.resize(390, 700);
    await form.filled();
    const boxOf = (part: string) => form.find(part).getBoundingClientRect();
    const boxes = () =>
      ['ion-header', 'ion-content', 'app-form-foot'].map((part) => {
        const { top, bottom } = boxOf(part);
        return [top, bottom];
      });
    const before = boxes();
    expect(before[2][1]).toBe(700);

    form.get(BrewFormActions).run({ do: 'live' });
    await form.drawn();

    expect(boxes()).toEqual(before);
    const { top, bottom } = boxOf('app-live-view');
    expect([top, bottom]).toEqual([0, before[2][0]]);
  });

  describe('on a phone that lies on its side', () => {
    useScreen(844, 390);

    const box = (selector: string) =>
      form.find(selector).getBoundingClientRect();

    beforeEach(async () => {
      form.resize(844, 390);
      form.session.sources.set(sourcesWith({ scale: true }));
      await form.filled();
      form.get(BrewFormActions).run({ do: 'live' });
      await form.drawn();
    });

    it('has the live view beside its chart, which is as high as the screen', () => {
      const [graph, panel, foot] = ['.graph', '.panel', 'app-form-foot'].map(
        box,
      );
      expect([graph.top, graph.bottom]).toEqual([0, 390]);
      expect([graph.left, graph.right]).toEqual([360, 844]);
      expect(panel.right).toBe(360);
      expect(panel.bottom).toBeCloseTo(foot.top, 0);
      expect([foot.left, foot.right, foot.bottom]).toEqual([0, 360, 390]);
    });

    it('gives the chart alone the whole width, and the bar as well', async () => {
      form.get(BrewFormActions).run({ do: 'graphOnly' });
      await form.drawn();
      const [graph, foot] = ['.graph', 'app-form-foot'].map(box);
      expect([graph.left, graph.right]).toEqual([0, 844]);
      expect(graph.bottom).toBeCloseTo(foot.top, 0);
      expect([foot.left, foot.right]).toEqual([0, 844]);
    });

    it('has the bar as wide as the form again once that is back', async () => {
      tap(form.find('app-live-view'), 'Back to the brew');
      await form.drawn();
      expect(box('app-form-foot').width).toBe(844);
    });

    it('keeps what is read and tapped clear of a camera in the screen', async () => {
      const page = form
        .find('app-live-view')
        .closest<HTMLElement>('app-brew-form');
      const sizes = {
        '--bq-gutter': '16px',
        '--bq-brew-column': '632px',
        '--bq-edge-start': '59px',
        '--bq-edge-end': '34px',
      };
      Object.entries(sizes).forEach(([name, size]) =>
        page?.style.setProperty(name, size),
      );
      await form.drawn();
      const [title, plate, bar, tare, done, chart] = [
        'app-live-view app-header ion-toolbar',
        'app-live-plate',
        'app-brew-bar',
        'app-brew-bar .side',
        'app-brew-bar .main',
        'app-live-chart',
      ].map(box);
      expect([title.left, title.right]).toEqual([59, 419]);
      expect([plate.left, plate.right]).toEqual([75, 403]);
      // The line above the keys goes on to the edge of the screen.
      expect([bar.left, bar.right]).toEqual([0, 419]);
      expect([tare.left, done.right]).toEqual([75, 403]);
      expect([chart.left, chart.right]).toEqual([419, 810]);
    });
  });

  it('gives a part below the live view nothing new until that closes', async () => {
    await form.filled();
    /** In its fields as well. */
    const shown = () => [
      form.find('ion-content').textContent,
      ...form
        .all<HTMLInputElement>('ion-content input')
        .map(({ value }) => value),
    ];
    form.session.start();
    form.get(BrewFormActions).run({ do: 'live' });
    await form.drawn();
    const before = shown();

    form.session.clock.set({ seconds: 12, milliseconds: 0 });
    form.session.measured.set({ beverage: 20 });
    form.session.send({ weight: 20 } satisfies Partial<BrewReading>);
    await form.drawn();
    expect(shown()).toEqual(before);

    form.session.stop();
    await form.drawn();
    expect(shown()).toContain('20,0');
  });

  it('fills the bar on the plate with each reading, and at once as the live view closes', async () => {
    // The last brew was a filter with 260 g of water.
    form.session.sources.set(sourcesWith({ scale: true, espresso: false }));
    await form.filled();
    const share = () =>
      form
        .find('app-brew-plate app-rest-bar')
        .style.getPropertyValue('--bq-rest');

    form.session.start();
    form.session.send({ weight: 130 });
    expect(share()).toBe('0.5');

    form.get(BrewFormActions).run({ do: 'live' });
    await form.drawn();
    form.session.send({ weight: 195 });
    expect(share()).toBe('0.5');

    tap(form.find('app-live-view'), 'Back to the brew');
    await form.drawn();
    expect(share()).toBe('0.75');
  });

  it('stops a shot at 44 g once that is typed, and never at the 4 before it', async () => {
    form.close();
    TestBed.resetTestingModule();
    form = new OpenedForm(
      BrewNewPage,
      { loadSpecificLastPreparation: { config: { uuid: 'espresso' } } },
      kitchen({
        settings: settings(true, {
          brew_by_weight_webhook: { active: true, url: 'http://plug.local' },
        } as never),
      }),
    );
    await form.filled();
    const stop = form.number('Stop at weight');

    stop.focus();
    for (const text of ['4', '44']) {
      stop.value = text;
      stop.dispatchEvent(new Event('input'));
      await form.drawn();
      expect(form.brew.plan().beverage).withContext(text).toBe(0);
    }
    stop.blur();
    await form.drawn();

    expect(form.brew.plan().beverage).toBe(44);
    expect(form.number('Stop at weight').value).toBe('44');
  });
});
