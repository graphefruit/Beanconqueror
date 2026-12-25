import type { BrewState } from '../../../../brew-session/brew-session';
import {
  kitchen,
  settings,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { useScreen } from '../../../../test-utils/screen-size';
import { shotOf } from '../../../../test-utils/stand-in-session';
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

  afterEach(() => form.close());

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
    /** The first key of the card or the head that leads there. */
    const key = (selector: string) => form.find(`${selector} button`);
    const main = () => form.find('app-form-foot .main');
    const wayBack = () =>
      form.find('app-live-view app-header-button ion-button');

    it('goes to the way back, and from there to the key that has led there', async () => {
      await open();
      const opener = key('app-brew-strip');
      // As WebKit does it, which gives a key no focus.
      opener.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await ask();
      expect(document.activeElement).toBe(wayBack());

      await leave();
      expect(document.activeElement).toBe(opener);
    });

    it('goes to the line that leads there again, where that key is gone', async () => {
      await open();
      const opener = key('app-brew-strip');
      opener.click();
      await ask();
      form.session.start();
      await form.drawn();
      opener.remove();

      await leave();
      expect(document.activeElement?.textContent).toContain('Recording · Live');
      expect(document.activeElement?.closest('app-form-line')).not.toBeNull();
    });

    it('stays on the main key, whether that starts the brew or ends it', async () => {
      await open();
      main().focus();
      form.session.start();
      await form.drawn();
      expect(document.activeElement).toBe(main());

      form.session.stop();
      await form.drawn();
      expect(document.activeElement).toBe(main());
    });

    it('goes to the main key from what a brew covers that a device begins', async () => {
      await open();
      key('app-brew-strip').focus();
      form.session.start('scaleWeight');
      await form.drawn();
      expect(document.activeElement).toBe(main());
    });

    it('goes to the title of the form from a live view that a device closes', async () => {
      await open();
      await ask();
      form.session.start();
      await form.drawn();
      expect(document.activeElement).toBe(wayBack());

      form.session.stop({ stoppedBy: 'weightReached' });
      await form.drawn();
      expect(document.activeElement).toBe(form.find('ion-header h1'));
    });

    it('stays in a sheet that is open as the brew begins', async () => {
      await open();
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
