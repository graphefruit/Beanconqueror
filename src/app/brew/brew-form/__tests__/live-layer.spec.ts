import { TestBed } from '@angular/core/testing';

import type { BrewState } from '../../../../brew-session/brew-session';
import {
  kitchen,
  settings,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { FakeScale } from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { useScreen } from '../../../../test-utils/screen-size';
import { sourcesWith } from '../../../../test-utils/sources-with';
import { shotOf } from '../../../../test-utils/stand-in-session';
import { stepFrames } from '../../../../test-utils/stepped-frames';
import { tap } from '../../../../test-utils/tap';
import { BrewFormActions } from '../brew-form-actions';
import { BrewNewPage } from '../brew-new.page';
import { LiveLayer } from '../live-layer';
import { OpenedForm } from './opened-form';

const READY: BrewState = { phase: 'before' };
const GETS_READY: readonly BrewState[] = [
  { phase: 'starting' },
  { phase: 'waiting', for: 'scale' },
  { phase: 'waiting', for: 'machine' },
];

describe('the live view over the form', () => {
  useScreen(390, 844);

  let form: OpenedForm<BrewNewPage>;

  beforeEach(() => runFramesAtOnce());

  afterEach(() => {
    TestBed.inject(DeviceState).setScale(null);
    form.close();
  });

  /** @param opensItself with the start, as the settings of a new installation have it */
  async function open(opensItself = true): Promise<void> {
    form = new OpenedForm(
      BrewNewPage,
      {},
      kitchen({
        settings: settings(true, {
          bluetooth_scale_maximize_on_start_timer: opensItself,
        } as object),
      }),
    );
    form.resize(390, 844);
    await form.filled();
  }

  const connectScale = async () => {
    TestBed.inject(DeviceState).setScale(new FakeScale('mine'));
    form.session.sources.set(sourcesWith({ scale: true }));
    await form.drawn();
  };
  const layer = () => form.get(LiveLayer);
  const isOpen = () => layer().isOpen();
  const ask = async () => {
    form.get(BrewFormActions).run({ do: 'live' });
    await form.drawn();
  };
  const leave = async () => {
    tap(form.find('app-live-view'), 'Back to the brew');
    await form.drawn();
  };
  const set = async (state: BrewState) => {
    form.session.state.set(state);
    await form.drawn();
  };

  it('is there before the brew and can be left again, which starts nothing', async () => {
    await open();
    expect(isOpen()).toBeFalse();

    await ask();
    expect(isOpen()).toBeTrue();
    expect(form.find('app-live-view').inert).toBeFalse();

    await leave();
    expect(isOpen()).toBeFalse();
    expect(form.find('app-live-view').inert).toBeTrue();
    expect(form.session.pressed).toEqual([]);
  });

  it('opens with the start, also of a brew that no device measures', async () => {
    await open();
    form.session.start();
    expect(isOpen()).toBeTrue();
  });

  it('leaves the form in sight at the start where the settings want that', async () => {
    await open(false);
    for (const state of GETS_READY) {
      form.session.state.set(state);
      expect(isOpen()).toBeFalse();
    }
    form.session.start();
    expect(isOpen()).toBeFalse();
  });

  it('is open from the tap on "Start" on, and goes with a start that is taken back', async () => {
    await open();
    for (const state of GETS_READY) {
      form.session.state.set(state);
      expect(isOpen()).toBeTrue();
      form.session.state.set(READY);
      form.session.tell({ kind: 'reset' });
      expect(isOpen()).toBeFalse();
    }
  });

  it('stays for the next try where it was open before the start that is taken back', async () => {
    await open();
    await ask();
    form.session.wait('scale');
    form.session.state.set(READY);
    form.session.tell({ kind: 'reset' });
    expect(isOpen()).toBeTrue();
  });

  for (const [opened, opensItself] of [
    ['with the start', true],
    ['in the wait', false],
  ] as const) {
    it(`ends the wait as somebody leaves it that was opened ${opened}: nothing begins unseen`, async () => {
      await open(opensItself);
      for (const state of GETS_READY) {
        await set(READY);
        await set(state);
        if (!opensItself) {
          await ask();
        }
        expect(isOpen()).toBeTrue();
        form.session.pressed.length = 0;
        await leave();
        expect(form.session.pressed).toEqual(['stopWaiting']);
      }
    });
  }

  it('leads back to the form in a shot, which goes on there', async () => {
    await open();
    form.session.start();
    await form.drawn();
    await leave();
    expect(isOpen()).toBeFalse();
    expect(form.session.pressed).toEqual([]);

    form.session.mark('firstDrip', 'scale');
    form.session.tell({ kind: 'countsAnew' });
    form.session.send({ weight: 12 });
    expect(isOpen()).toBeFalse();

    await ask();
    expect(isOpen()).toBeTrue();
  });

  describe('and the form below it', () => {
    /** What is written into the title and onto the paper, by what it is written into. */
    let written: string[];
    let watch: MutationObserver;

    const note = (changes: readonly MutationRecord[]) =>
      changes.forEach(({ type, target, attributeName }) =>
        written.push(
          `${type} ${attributeName ?? ''} ${target.nodeName} ${target.parentElement?.tagName}`,
        ),
      );
    const drawn = async () => {
      await form.drawn();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      note(watch.takeRecords());
    };

    beforeEach(async () => {
      await open();
      await connectScale();
      written = [];
      watch = new MutationObserver(note);
      for (const part of ['app-form-head', '.paper']) {
        watch.observe(form.find(part), {
          attributes: true,
          childList: true,
          characterData: true,
          subtree: true,
        });
      }
    });

    afterEach(() => watch.disconnect());

    it('goes out of reach only once the live view has come, and is back at once', async () => {
      const frames = stepFrames();
      const isOut = () =>
        ['ion-header', 'ion-content'].map((part) => form.find(part).inert);
      const nextFrame = async () => {
        frames.next();
        await new Promise((resolve) => setTimeout(resolve));
        await form.drawn();
      };
      layer().open();
      await form.drawn();
      expect(form.find('app-live-view').inert).toBeFalse();
      expect(isOut()).toEqual([false, false]);

      await nextFrame();
      await nextFrame();
      expect(isOut()).toEqual([true, true]);

      layer().close();
      await form.drawn();
      expect(isOut()).toEqual([false, false]);
    });

    it('gets nothing from the tap on "Start" to the end of the brew, and all of it then', async () => {
      form.session.state.set({ phase: 'starting' });
      await drawn();
      form.session.wait('scale');
      await drawn();
      form.session.start();
      for (let grams = 0; grams < 40; grams++) {
        form.session.send({ weight: grams, flow: 2 });
      }
      form.session.mark('firstDrip', 'scale');
      form.session.clock.set({ seconds: 12, milliseconds: 0 });
      form.session.ignoreWeight(true);
      TestBed.inject(DeviceState).setScale(null);
      form.session.sources.set(sourcesWith({ scale: true }, { scale: false }));
      await drawn();
      expect(written).toEqual([]);

      form.session.stop({ measured: { water: 39 } });
      await drawn();
      expect(
        form
          .all<HTMLInputElement>('app-result-plate input')
          .map(({ value }) => value),
      ).toContain('39,0');
    });
  });

  describe('after the end of the brew', () => {
    it('comes back if the brew goes on that a device had ended', async () => {
      await open();
      form.session.start();
      form.session.stop({ stoppedBy: 'scaleButton' });
      expect(isOpen()).toBeFalse();
      form.session.resume();
      expect(isOpen()).toBeTrue();
    });

    it('stays away once "Done" has led to the form', async () => {
      await open();
      form.session.start();
      form.session.stop();
      expect(isOpen()).toBeFalse();
      form.session.resume();
      expect(isOpen()).toBeFalse();
    });

    it('stays away from a shot that somebody has followed in the form', async () => {
      await open();
      form.session.start();
      await form.drawn();
      await leave();
      form.session.stop({ stoppedBy: 'weightReached' });
      form.session.resume();
      expect(isOpen()).toBeFalse();
    });

    it('has nothing of the last brew in the next one', async () => {
      await open(false);
      await ask();
      form.session.start();
      form.session.stop({ stoppedBy: 'scaleButton' });
      form.session.reset();
      form.session.start();
      form.session.stop();
      form.session.resume();
      expect(isOpen()).toBeFalse();
    });

    it('goes with a shot that is thrown away', async () => {
      await open();
      form.session.start();
      form.session.tell({ kind: 'reset', shot: shotOf() });
      expect(isOpen()).toBeFalse();
    });
  });

  describe('and the focus', () => {
    const main = () => form.find('app-form-foot .main');
    const wayBack = () =>
      form.find('app-live-view app-header-button ion-button');
    /** "Live" on the card of the devices, there until the brew begins. */
    const opener = () => form.find('app-measuring-card .live');
    /** As WebKit does it, which gives a key that is tapped no focus. */
    const tapOpener = async () => {
      opener().click();
      await form.drawn();
    };

    beforeEach(async () => {
      await open();
      await connectScale();
    });

    it('goes to the way back, and from there to the key that has led there', async () => {
      await tapOpener();
      expect(document.activeElement).toBe(wayBack());

      await leave();
      expect(document.activeElement).toBe(opener());
    });

    it('goes to the line that leads there again, where that key is gone', async () => {
      await tapOpener();
      form.session.start();
      await form.drawn();

      await leave();
      expect(document.activeElement?.textContent).toContain('Recording · Live');
      expect(document.activeElement?.closest('app-form-line')).not.toBeNull();
    });

    it('stays on the main key, whether that starts the brew or ends it', async () => {
      main().focus();
      form.session.start();
      await form.drawn();
      expect(document.activeElement).toBe(main());

      form.session.stop();
      await form.drawn();
      expect(document.activeElement).toBe(main());
    });

    it('goes to the main key from what a brew covers that a device begins', async () => {
      opener().focus();
      form.session.start('scaleWeight');
      await form.drawn();
      expect(document.activeElement).toBe(main());
    });

    it('goes to the title of the form from a live view that a device closes', async () => {
      await tapOpener();
      form.session.start();
      await form.drawn();
      expect(document.activeElement).toBe(wayBack());

      form.session.stop({ stoppedBy: 'weightReached' });
      await form.drawn();
      expect(document.activeElement).toBe(form.find('ion-header h1'));
    });

    it('stays in a sheet that is open as the brew begins', async () => {
      const sheet = document.createElement('ion-content');
      sheet.innerHTML = '<button>Choose</button>';
      document.body.append(sheet);
      await sheet.getScrollElement();
      const inSheet = sheet.querySelector('button');
      inSheet.focus();
      expect(document.activeElement).toBe(inSheet);

      form.session.start('scaleWeight');
      await form.drawn();
      expect(document.activeElement).toBe(inSheet);
      sheet.remove();
    });
  });
});
