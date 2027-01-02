import {
  createEnvironmentInjector,
  DestroyRef,
  EnvironmentInjector,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ToastButton, ToastController } from '@ionic/angular';

import { StateChangeListener } from '@capacitor/screen-reader';
import { TranslateService } from '@ngx-translate/core';

import {
  appTextScale,
  refreshTextScale,
} from '../../classes/angular/text-scale';
import {
  advance,
  drainMicrotasks,
  installFakeClock,
  uninstallFakeClock,
} from '../../test-utils/fake-clock';
import { keepInPlace } from '../a11y/focus-when-shown';
import {
  AnnouncementPoliteness,
  LIVE_REGION,
  LiveRegion,
} from '../a11y/live-region';
import {
  SCREEN_READER,
  ScreenReaderSource,
} from '../a11y/screen-reader-state.service';
import {
  coveredBy,
  ERROR_CLASS,
  INFO_TOAST_DURATION_MS,
  INFO_TOAST_DURATION_SCREEN_READER_MS,
  isStacked,
  KEYS_CLASS,
  STACKED_CLASS,
  TWO_KEYS_TOAST_MS,
  UIToast,
  UNDO_TOAST_MS,
  UNDO_TOAST_SCREEN_READER_MS,
} from '../uiToast';

const TRANSLATIONS: Record<string, string> = {
  TOAST_BREW_ADDED_SUCCESSFULLY: 'Brew added successfully',
  'VISUALIZER.CONNECTION.SUCCESSFULLY': 'Connected to Visualizer',
  SAVING_BREW_COUNTDOWN: 'Saving brew in {{time}}',
  CANCEL: 'Cancel',
  SAVE_NOW: 'Save now',
  CLOSE: 'Schließen',
  TOAST_UNDO_BUTTON: 'Undo',
  TOAST_UNDONE_A11Y: 'Undone',
  RESET_DONE: 'Reset: {{name}}',
  LINK_KEPT: 'Link kept',
  FORGET: 'Forget',
  LINK_LOST: 'Link lost',
  TOAST_ERROR: 'Fehler',
  TOAST_WITH_ONE_KEY_SCREEN_READER: '{{message}}. {{keyName}} available',
  TOAST_WITH_TWO_KEYS_SCREEN_READER:
    '{{message}}. {{firstKeyName}} and {{secondKeyName}} available',
};

class FakeLiveRegion implements LiveRegion {
  public readonly heard: {
    message: string;
    politeness: AnnouncementPoliteness;
  }[] = [];

  public announce(message: string, politeness: AnnouncementPoliteness): void {
    this.heard.push({ message, politeness });
  }
}

/** An ion-toast as far as the service sees it, with Ionic's live region. */
interface FakeToast extends HTMLElement {
  message: string;
  buttons?: ToastButton[];
  duration: number;
  present: jasmine.Spy<() => Promise<void>>;
  onDidDismiss: () => Promise<{ role?: string }>;
  /** aria-live of the toast's own live region when present() was called. */
  liveWhenPresented?: string | null;
  close(role: string): void;
  dismiss: (data?: unknown, role?: string) => Promise<boolean>;
  icon?: string;
  header?: string;
  layout?: string;
  cssClass?: string;
  isInReach?: boolean;
  /** The role it was closed with. */
  closedWith?: string;
}

function createToast(withShadowRoot = true): FakeToast {
  const toast = document.createElement('div') as unknown as FakeToast;
  let close: (detail: { role?: string }) => void;
  const dismissed = new Promise<{ role?: string }>((resolve) => {
    close = resolve;
  });
  const region = document.createElement('div');
  region.setAttribute('role', 'status');
  region.setAttribute('aria-atomic', 'true');
  region.setAttribute('aria-live', 'polite');
  if (withShadowRoot) {
    toast.attachShadow({ mode: 'open' }).append(region);
  }
  toast.present = jasmine.createSpy('present').and.callFake(() => {
    toast.liveWhenPresented = region.getAttribute('aria-live');
    return Promise.resolve();
  });
  toast.onDidDismiss = () => dismissed;
  toast.close = (role) => close({ role });
  toast.dismiss = (_data, role) => {
    toast.closedWith ??= role;
    close({ role });
    return Promise.resolve(true);
  };
  return toast;
}

describe('UIToast', () => {
  let liveRegion: FakeLiveRegion;
  let toasts: FakeToast[];
  let withShadowRoot: boolean;

  beforeEach(() => {
    installFakeClock();
  });

  afterEach(async () => {
    toasts?.forEach((toast) => toast.close('end'));
    await drainMicrotasks();
    uninstallFakeClock();
  });

  function createService(
    screenReader: ScreenReaderSource | null = null,
  ): UIToast {
    liveRegion = new FakeLiveRegion();
    toasts = [];
    withShadowRoot = true;
    TestBed.configureTestingModule({
      providers: [
        { provide: LIVE_REGION, useValue: liveRegion },
        { provide: SCREEN_READER, useValue: screenReader },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string, params?: Record<string, string>) =>
              (TRANSLATIONS[key] ?? key).replace(
                /{{(\w+)}}/g,
                (_, name: string) => params?.[name] ?? '',
              ),
          },
        },
        {
          provide: ToastController,
          useValue: {
            create: (options: {
              message: string;
              buttons?: ToastButton[];
              duration: number;
              icon?: string;
              header?: string;
              layout?: string;
              cssClass?: string;
            }) => {
              const toast = createToast(withShadowRoot);
              toast.message = options.message;
              toast.icon = options.icon;
              toast.header = options.header;
              toast.buttons = options.buttons;
              toast.duration = options.duration;
              toast.layout = options.layout;
              toast.cssClass = options.cssClass;
              toasts.push(toast);
              return Promise.resolve(toast);
            },
          },
        },
      ],
    });
    return TestBed.inject(UIToast);
  }

  function liveState(toast: FakeToast): string | null | undefined {
    return toast.shadowRoot
      ?.querySelector('[role="status"]')
      ?.getAttribute('aria-live');
  }

  it('announces an info toast once and politely, with its own live region turned off', async () => {
    const uiToast = createService();

    void uiToast.showInfoToast('TOAST_BREW_ADDED_SUCCESSFULLY');
    await drainMicrotasks();

    expect(toasts.length).toBe(1);
    expect(toasts[0].present).toHaveBeenCalledTimes(1);
    expect(toasts[0].liveWhenPresented).toBe('off');
    expect(liveState(toasts[0])).toBe('off');
    expect(liveRegion.heard).toEqual([
      { message: 'Brew added successfully', politeness: 'polite' },
    ]);
  });

  it('announces a message it is told not to translate as it is', async () => {
    const uiToast = createService();

    void uiToast.showInfoToast('Could not read the logs', false);
    await drainMicrotasks();

    expect(toasts[0].message).toBe('Could not read the logs');
    expect(liveRegion.heard).toEqual([
      { message: 'Could not read the logs', politeness: 'polite' },
    ]);
  });

  it('says what it is told to say in place of the message it shows', async () => {
    const uiToast = createService();

    void uiToast.showInfoToast(
      'Scale connected - Pearl / AA:BB',
      false,
      'Pearl, connected',
    );
    await drainMicrotasks();

    expect(toasts[0].message).toBe('Scale connected - Pearl / AA:BB');
    expect(liveRegion.heard).toEqual([
      { message: 'Pearl, connected', politeness: 'polite' },
    ]);
  });

  it('shows what was done with a tick, what was not with another sign, and no key', async () => {
    const uiToast = createService();

    void uiToast.showInfoToast('TOAST_BREW_ADDED_SUCCESSFULLY');
    void uiToast.showNoteToast('LINK_KEPT', true, { key: 'link' });
    await drainMicrotasks();

    expect(toasts.map(({ icon }) => icon)).toEqual([
      'checkmark-circle-outline',
      'information-circle-outline',
    ]);
    expect(toasts.map(({ buttons }) => buttons)).toEqual([[], []]);
  });

  it('keeps what went wrong until it is closed, and says it at once', async () => {
    const uiToast = createService();

    void uiToast.showErrorToast('LINK_LOST');
    await drainMicrotasks();
    const [toast] = toasts;

    expect([toast.header, toast.message]).toEqual(['Fehler', 'Link lost']);
    expect(toast.icon).toBe('warning-outline');
    expect(toast.cssClass).toContain(ERROR_CLASS);
    expect(liveRegion.heard).toEqual([
      { message: 'Fehler: Link lost', politeness: 'assertive' },
    ]);
    // With the symbol of every other "✕", named in the app language.
    expect(toast.buttons).toEqual([
      jasmine.objectContaining({
        icon: 'close-outline',
        role: 'cancel',
        htmlAttributes: { 'aria-label': 'Schließen' },
      }),
    ]);
    await advance(600_000);
    expect(toast.closedWith).toBeUndefined();

    // The same once more takes its place, so they do not pile up.
    void uiToast.showErrorToast('LINK_LOST');
    await drainMicrotasks();
    expect(toast.closedWith).toBe('cancel');
  });

  it('gives a message that only tells something way to the next one of any kind', async () => {
    const uiToast = createService();

    void uiToast.showInfoToast('LINK_KEPT');
    await drainMicrotasks();
    void uiToast.showUndoToast('RESET_DONE');
    await drainMicrotasks();
    void uiToast.showInfoToast('LINK_KEPT');
    await drainMicrotasks();

    expect(toasts.map(({ closedWith }) => closedWith)).toEqual([
      'cancel',
      undefined,
      undefined,
    ]);
  });

  describe('goes by itself', () => {
    /** Shown for `time`, and gone right after it. */
    async function expectToStay(toast: FakeToast, time: number): Promise<void> {
      await advance(time - 1);
      expect(toast.closedWith).toBeUndefined();
      await advance(1);
      expect(toast.closedWith).toBe('timeout');
    }

    it('after 4 seconds, a long one after 90 ms for each letter', async () => {
      const uiToast = createService();
      void uiToast.showInfoToast('LINK_KEPT');
      await drainMicrotasks();
      await expectToStay(toasts[0], 4000);

      void uiToast.showInfoToast('x'.repeat(200), false);
      await drainMicrotasks();
      await expectToStay(toasts[1], 18_000);
    });

    it('after 8 seconds with one key and 20 with two', async () => {
      const uiToast = createService();
      void uiToast.showUndoToast('RESET_DONE');
      await drainMicrotasks();
      await expectToStay(toasts[0], UNDO_TOAST_MS);

      const run = () => Promise.resolve(true);
      void uiToast.showUndoToast('RESET_DONE', undefined, {
        also: [{ text: 'Show', done: '', said: '', run }],
      });
      await drainMicrotasks();
      expect(liveRegion.heard.at(-1)?.message).toBe(
        'Reset: . Show and Undo available',
      );
      await expectToStay(toasts[1], TWO_KEYS_TOAST_MS);
    });

    it('not from under the mouse, a finger or the focus', async () => {
      const uiToast = createService();
      void uiToast.showUndoToast('RESET_DONE');
      await drainMicrotasks();
      const [toast] = toasts;
      toast.dispatchEvent(new PointerEvent('pointerenter', { clientX: 9 }));
      toast.dispatchEvent(new PointerEvent('pointermove', { clientX: 12 }));
      await advance(20_000);
      expect(toast.closedWith).toBeUndefined();

      toast.dispatchEvent(new PointerEvent('pointerleave'));
      toast.dispatchEvent(new PointerEvent('pointerenter'));
      toast.dispatchEvent(new PointerEvent('pointerdown'));
      await advance(20_000);
      expect(toast.closedWith).toBeUndefined();

      toast.dispatchEvent(new PointerEvent('pointerleave'));
      document.body.append(toast);
      toast.tabIndex = 0;
      toast.focus();
      await advance(20_000);
      expect(toast.closedWith).toBeUndefined();

      toast.blur();
      await advance(1500);
      expect(toast.closedWith).toBe('timeout');
      toast.remove();
    });
  });

  it('goes in time also where it appears under a mouse that rests there', async () => {
    const uiToast = createService();
    void uiToast.showInfoToast('LINK_KEPT');
    await drainMicrotasks();
    const at = { clientX: 180, clientY: 650, pointerType: 'mouse' };
    toasts[0].dispatchEvent(new PointerEvent('pointerenter', at));
    // The browser tells of the resting mouse once more as the page is laid out.
    toasts[0].dispatchEvent(new PointerEvent('pointermove', at));

    await advance(INFO_TOAST_DURATION_MS);
    expect(toasts[0].closedWith).toBe('timeout');
  });

  it('counts the time to undo only while the message shows, not below a newer one', async () => {
    const uiToast = createService();
    const undone = uiToast.showUndoToast('RESET_DONE');
    await drainMicrotasks();
    await advance(3000);

    void uiToast.showErrorToast('LINK_LOST');
    await drainMicrotasks();
    await advance(10_000);
    expect(toasts[0].closedWith).toBeUndefined();

    // It shows again with the time that was left.
    toasts[1].close('cancel');
    await drainMicrotasks();
    await advance(UNDO_TOAST_MS - 3000 - 1);
    expect(toasts[0].closedWith).toBeUndefined();
    await advance(1);
    expect(toasts[0].closedWith).toBe('timeout');
    expect(await undone).toBeFalse();
  });

  it('still announces a toast that has no shadow root', async () => {
    const uiToast = createService();
    withShadowRoot = false;

    void uiToast.showInfoToast('TOAST_BREW_ADDED_SUCCESSFULLY');
    await drainMicrotasks();

    expect(toasts[0].present).toHaveBeenCalledTimes(1);
    expect(liveRegion.heard.length).toBe(1);
  });

  it('announces the automatic save countdown once, not every second', async () => {
    const uiToast = createService();
    let role: string | undefined;

    void uiToast
      .showAutomaticSaveTimer(3, new AbortController().signal)
      .then((result) => (role = result));
    await drainMicrotasks();
    const [toast] = toasts;
    expect(toast.liveWhenPresented).toBe('off');

    await advance(1000);
    expect(toast.message).toBe('Saving brew in 2');
    await advance(2000);
    expect(toast.message).toBe('Saving brew in 0');
    toast.close('timeout');
    await drainMicrotasks();

    expect(role).toBe('timeout');
    expect(liveRegion.heard).toEqual([
      { message: 'Saving brew in 3', politeness: 'polite' },
    ]);
  });

  it('closes the automatic save countdown as "Cancel" does once it is ended', async () => {
    const uiToast = createService();
    const countdown = new AbortController();
    let role: string | undefined;
    void uiToast
      .showAutomaticSaveTimer(3, countdown.signal)
      .then((result) => (role = result));
    await drainMicrotasks();
    await advance(1000);

    countdown.abort();
    await drainMicrotasks();

    expect(role).toBe('cancel');
    // It counts no further behind the closed toast.
    await advance(3000);
    expect(toasts[0].message).toBe('Saving brew in 2');
  });

  it('shows no countdown that was ended while its toast was made', async () => {
    const uiToast = createService();
    const countdown = new AbortController();
    let role: string | undefined;

    void uiToast
      .showAutomaticSaveTimer(3, countdown.signal)
      .then((result) => (role = result));
    countdown.abort();
    await drainMicrotasks();

    expect(role).toBe('cancel');
    expect(toasts[0].present).not.toHaveBeenCalled();
    expect(liveRegion.heard).toEqual([]);
  });

  it('offers to undo and tells whether it was chosen', async () => {
    const uiToast = createService();

    const undone = uiToast.showUndoToast('RESET_DONE', { name: 'Scale' });
    await drainMicrotasks();
    const [toast] = toasts;
    expect(toast.message).toBe('Reset: Scale');
    expect(toast.liveWhenPresented).toBe('off');
    expect(toast.buttons).toEqual([
      { text: 'Undo', role: 'undo', icon: 'arrow-undo-outline' },
    ]);
    // Said with the button, which a screen reader user has to find in time.
    expect(liveRegion.heard).toEqual([
      { message: 'Reset: Scale. Undo available', politeness: 'polite' },
    ]);

    toast.close('undo');
    expect(await undone).toBeTrue();
  });

  it('says more than the short message where the caller gives it', async () => {
    const uiToast = createService();

    void uiToast.showUndoToast(
      'RESET_DONE',
      { name: 'Scale' },
      { said: 'Reset: Scale and its values' },
    );
    await drainMicrotasks();

    expect(toasts[0].message).toBe('Reset: Scale');
    expect(liveRegion.heard).toEqual([
      {
        message: 'Reset: Scale and its values. Undo available',
        politeness: 'polite',
      },
    ]);
    toasts[0].close('timeout');
  });

  it('offers a further button before Undo that leaves the toast open', async () => {
    const uiToast = createService();
    const run = jasmine.createSpy('run').and.resolveTo(true);

    void uiToast.showUndoToast(
      'RESET_DONE',
      { name: 'Scale' },
      {
        said: 'Reset, S c a l e',
        also: [{ text: 'Copy IDs', done: '✓ Copied', said: 'Copied', run }],
      },
    );
    await drainMicrotasks();
    const [toast] = toasts;
    expect(toast.buttons?.map((button) => button.text)).toEqual([
      'Copy IDs',
      'Undo',
    ]);
    expect(liveRegion.heard[0].message).toBe(
      'Reset, S c a l e. Copy IDs and Undo available',
    );

    const kept = await (toast.buttons[0].handler as () => Promise<boolean>)();

    expect(kept).toBeFalse();
    expect(run).toHaveBeenCalledTimes(1);
    expect(toast.buttons?.[0].text).toBe('✓ Copied');
    expect(liveRegion.heard.at(-1)?.message).toBe('Copied');
  });

  it('closes with a further button that leads on elsewhere', async () => {
    const uiToast = createService();
    const run = jasmine.createSpy('run').and.resolveTo(true);

    void uiToast.showUndoToast('RESET_DONE', undefined, {
      also: [{ text: 'Archive', done: '', said: '', closes: true, run }],
    });
    await drainMicrotasks();
    const closes = await (
      toasts[0].buttons[0].handler as () => Promise<boolean>
    )();

    expect(closes).toBeTrue();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('with large text moves the focus out from under the toast and lets its text scroll by Tab', async () => {
    appTextScale();
    document.documentElement.style.fontSize = '150%';
    refreshTextScale(document);
    const page = document.createElement('ion-content') as unknown as {
      scrollByPoint: jasmine.Spy;
    } & HTMLElement;
    page.scrollByPoint = jasmine.createSpy('scrollByPoint').and.resolveTo();
    const field = document.createElement('button');
    page.append(field);
    document.body.append(page);
    spyOn(field, 'getBoundingClientRect').and.returnValue(
      new DOMRect(0, 560, 300, 60),
    );
    try {
      const uiToast = createService();
      void uiToast.showInfoToast('TOAST_BREW_ADDED_SUCCESSFULLY');
      await drainMicrotasks();
      const [toast] = toasts;
      const wrapper = document.createElement('div');
      wrapper.className = 'toast-wrapper';
      const inside = document.createElement('div');
      inside.className = 'toast-container';
      spyOnProperty(inside, 'scrollHeight').and.returnValue(400);
      spyOnProperty(inside, 'clientHeight').and.returnValue(300);
      wrapper.append(inside);
      toast.shadowRoot.append(wrapper);
      spyOn(wrapper, 'getBoundingClientRect').and.returnValue(
        new DOMRect(0, 500, 300, 300),
      );
      field.focus();
      await drainMicrotasks();

      expect(inside.tabIndex).toBe(0);
      expect(page.scrollByPoint).toHaveBeenCalledWith(0, 120, 0);
    } finally {
      page.remove();
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
  });

  it('with large text leaves under the finger what was just tapped, and moves anything else clear', async () => {
    appTextScale();
    document.documentElement.style.fontSize = '150%';
    refreshTextScale(document);
    const page = document.createElement('ion-content');
    const scrollByPoint = jasmine.createSpy('scrollByPoint').and.resolveTo();
    Object.assign(page, {
      scrollByPoint,
      getScrollElement: () => new Promise(() => undefined),
    });
    const tapped = document.createElement('button');
    const other = document.createElement('button');
    page.append(tapped, other);
    document.body.append(page);
    for (const button of [tapped, other]) {
      spyOn(button, 'getBoundingClientRect').and.returnValue(
        new DOMRect(0, 560, 300, 60),
      );
    }
    try {
      const uiToast = createService();
      const showOver = async (button: HTMLElement) => {
        button.focus();
        const shown = toasts.length;
        void uiToast.showInfoToast('TOAST_BREW_ADDED_SUCCESSFULLY');
        while (toasts.length === shown) {
          await Promise.resolve();
        }
        const wrapper = document.createElement('div');
        wrapper.className = 'toast-wrapper';
        spyOn(wrapper, 'getBoundingClientRect').and.returnValue(
          new DOMRect(0, 500, 300, 300),
        );
        toasts[shown].shadowRoot.append(wrapper);
        await drainMicrotasks();
      };

      keepInPlace(tapped);
      await showOver(tapped);
      expect(scrollByPoint).not.toHaveBeenCalled();

      await showOver(other);
      expect(scrollByPoint).toHaveBeenCalledWith(0, 120, 0);
    } finally {
      page.remove();
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
  });

  it('puts further buttons below the message, where they wrap into rows', async () => {
    const uiToast = createService();

    void uiToast.showUndoToast('RESET_DONE', undefined, {
      also: [
        {
          text: 'Copy IDs',
          done: '',
          said: '',
          run: () => Promise.resolve(true),
        },
      ],
    });
    void uiToast.showUndoToast('RESET_DONE');
    await drainMicrotasks();

    const [further, plain] = toasts;
    expect(further.layout).toBe('stacked');
    expect(further.cssClass).toContain(STACKED_CLASS);
    expect(further.shadowRoot?.querySelector('style')?.textContent).toContain(
      'flex-wrap: wrap',
    );
    expect(plain.layout).toBeUndefined();
    expect(plain.cssClass).toBe(KEYS_CLASS);
  });

  it('with large text puts Undo below the message, from 200 % as measured', async () => {
    appTextScale();
    // A hair below 200 %, as a browser may lay 1rem out.
    document.documentElement.style.fontSize = '31.984375px';
    refreshTextScale(document);
    try {
      const uiToast = createService();
      void uiToast.showUndoToast('RESET_DONE');
      void uiToast.showRetryToast('RESET_DONE');
      void uiToast.showInfoToast('TOAST_BREW_ADDED_SUCCESSFULLY');
      await drainMicrotasks();

      expect(toasts.map((toast) => toast.layout)).toEqual([
        'stacked',
        'stacked',
        undefined,
      ]);
    } finally {
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
  });

  it('stacks the buttons where beside the message they would not fit', () => {
    const close: ToastButton = { role: 'cancel', icon: 'close-outline' };
    expect(isStacked([close], true)).toBeFalse();
    expect(isStacked([{ text: 'Undo' }, close], false)).toBeFalse();
    expect(isStacked([{ text: 'Undo' }, close], true)).toBeTrue();
    expect(
      isStacked([{ text: 'Copy IDs' }, { text: 'Undo' }, close], false),
    ).toBeTrue();
  });

  it('with large text lets the message alone scroll when stacked, reached by Tab', async () => {
    appTextScale();
    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    try {
      const uiToast = createService();
      void uiToast.showUndoToast('RESET_DONE');
      await drainMicrotasks();
      const [toast] = toasts;
      const container = document.createElement('div');
      container.className = 'toast-container';
      const message = document.createElement('div');
      message.className = 'toast-content';
      spyOnProperty(message, 'scrollHeight').and.returnValue(400);
      spyOnProperty(message, 'clientHeight').and.returnValue(200);
      container.append(message);
      toast.shadowRoot.append(container);
      document.body.focus();
      document.dispatchEvent(new FocusEvent('focusin'));

      expect(message.tabIndex).toBe(0);
      expect(container.tabIndex).toBe(-1);
    } finally {
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
  });

  it('measures how far the focus is under the toast', () => {
    const toast = { top: 500, bottom: 700, left: 0, right: 300 };
    expect(
      coveredBy({ top: 560, bottom: 620, left: 0, right: 300 }, toast),
    ).toBe(120);
    expect(
      coveredBy({ top: 400, bottom: 480, left: 0, right: 300 }, toast),
    ).toBe(0);
    expect(
      coveredBy({ top: 560, bottom: 620, left: 310, right: 400 }, toast),
    ).toBe(0);
  });

  it('keeps the further button as it was when it did not work', async () => {
    const uiToast = createService();

    void uiToast.showUndoToast('RESET_DONE', undefined, {
      also: [
        {
          text: 'Copy IDs',
          done: '✓ Copied',
          said: 'Copied',
          run: () => Promise.resolve(false),
        },
      ],
    });
    await drainMicrotasks();
    const [toast] = toasts;
    await (toast.buttons[0].handler as () => Promise<boolean>)();

    expect(toast.buttons?.[0].text).toBe('Copy IDs');
  });

  it('says briefly that the change was taken back', () => {
    const uiToast = createService();

    uiToast.announceUndone();

    expect(liveRegion.heard).toEqual([
      { message: 'Undone', politeness: 'polite' },
    ]);
  });

  it('resolves false when the undo toast times out', async () => {
    const uiToast = createService();

    const undone = uiToast.showUndoToast('RESET_DONE');
    await drainMicrotasks();
    toasts[0].close('timeout');

    expect(await undone).toBeFalse();
  });

  describe('an info toast with a key or for a screen', () => {
    it('takes the place of the one with the same key still shown', async () => {
      const uiToast = createService();
      const options = { key: 'hint' };

      void uiToast.showInfoToast('First', false, undefined, options);
      await drainMicrotasks();
      const firstDismiss = spyOn(toasts[0], 'dismiss').and.callThrough();
      void uiToast.showInfoToast('Other', false, undefined, { key: 'other' });
      void uiToast.showInfoToast('Second', false, undefined, options);
      await drainMicrotasks();

      expect(firstDismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
      const secondDismiss = spyOn(toasts[2], 'dismiss').and.callThrough();
      toasts[1].close('cancel');
      toasts[2].close('cancel');
      await drainMicrotasks();
      void uiToast.showInfoToast('Third', false, undefined, options);
      await drainMicrotasks();

      // Gone already, so there is nothing to replace.
      expect(secondDismiss).not.toHaveBeenCalled();
      expect(toasts.map((toast) => toast.message)).toEqual([
        'First',
        'Other',
        'Second',
        'Third',
      ]);
    });

    it('closes with its screen, and shows none for a screen already closed', async () => {
      const uiToast = createService();
      const injector = createEnvironmentInjector(
        [],
        TestBed.inject(EnvironmentInjector),
      );
      const until = injector.get(DestroyRef);

      void uiToast.showInfoToast('Hint', false, undefined, { until });
      await drainMicrotasks();
      const dismiss = spyOn(toasts[0], 'dismiss').and.callThrough();
      injector.destroy();
      expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');

      await uiToast.showInfoToast('Late', false, undefined, { until });
      expect(toasts[1].present).not.toHaveBeenCalled();
    });
  });

  describe('a message with a button of its own', () => {
    it('says the button with it and tells whether that was chosen', async () => {
      const uiToast = createService();

      const chosen = uiToast.showActionToast('LINK_KEPT', 'FORGET');
      const passed = uiToast.showActionToast('LINK_KEPT', 'FORGET');
      await drainMicrotasks();

      const [first, second] = toasts;
      expect(first.message).toBe('Link kept');
      expect(first.buttons?.map(({ text }) => text)).toEqual(['Forget']);
      expect(liveRegion.heard[0].message).toBe('Link kept. Forget available');

      first.close(first.buttons[0].role);
      second.close('timeout');
      expect(await chosen).toBeTrue();
      expect(await passed).toBeFalse();
    });

    it('gives way to the next one with the same key, also to one with Undo', async () => {
      const uiToast = createService();

      const kept = uiToast.showActionToast('LINK_KEPT', 'FORGET', {
        key: 'link',
      });
      await drainMicrotasks();
      const reset = uiToast.showUndoToast('RESET_DONE', {}, { key: 'link' });
      await drainMicrotasks();
      expect(await kept).toBeFalse();

      void uiToast.showInfoToast('LINK_KEPT', true, undefined, { key: 'link' });
      await drainMicrotasks();
      expect(await reset).toBeFalse();

      const another = uiToast.showUndoToast('RESET_DONE', {}, { key: 'scale' });
      await drainMicrotasks();
      toasts.at(-1).close('undo');
      expect(await another).toBeTrue();
    });

    it('stays where only a hint is to go', async () => {
      const uiToast = createService();
      void uiToast.showNoteToast('Hint', false);
      await drainMicrotasks();
      const dismiss = spyOn(toasts[0], 'dismiss').and.callThrough();
      uiToast.closeHint();
      expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');

      const kept = uiToast.showActionToast('LINK_KEPT', 'FORGET');
      await drainMicrotasks();
      uiToast.closeHint();
      toasts[1].close('action');
      expect(await kept).toBeTrue();
    });

    it('closes by its key once what it is about is over', async () => {
      const uiToast = createService();
      const kept = uiToast.showActionToast('LINK_KEPT', 'FORGET', {
        key: 'link',
      });
      await drainMicrotasks();

      uiToast.closeToast('scale');
      uiToast.closeToast('link');

      expect(await kept).toBeFalse();
      expect(() => uiToast.closeToast('link')).not.toThrow();
    });
  });

  describe('a message whose keys are in reach', () => {
    let form: HTMLElement;
    let field: HTMLInputElement;

    beforeEach(() => {
      form = document.createElement('div');
      form.innerHTML = '<input />';
      document.body.append(form);
      field = form.querySelector('input');
    });

    afterEach(() => {
      form.remove();
      toasts.forEach((toast) => toast.remove());
    });

    /** Ionic puts it into the page and gives it its buttons. */
    const shown = async () => {
      await drainMicrotasks();
      const toast = toasts.at(-1);
      const button = document.createElement('button');
      toast.shadowRoot.append(button);
      document.body.append(toast);
      return { toast, button };
    };
    const closes = (toast: FakeToast, role: string) => {
      toast.dispatchEvent(new CustomEvent('ionToastWillDismiss'));
      toast.close(role);
      return drainMicrotasks();
    };

    it('says so to whoever keeps the focus in a dialog, where it has any', async () => {
      const uiToast = createService();

      void uiToast.showUndoToast('RESET_DONE');
      void uiToast.showActionToast('LINK_KEPT', 'FORGET');
      void uiToast.showErrorToast('LINK_KEPT');
      void uiToast.showInfoToast('LINK_KEPT');
      await drainMicrotasks();

      expect(toasts.map(({ isInReach }) => isInReach === true)).toEqual([
        true,
        true,
        true,
        false,
      ]);
    });

    it('gives the focus back as it closes, to what had it before', async () => {
      const uiToast = createService();
      field.focus();
      void uiToast.showUndoToast('RESET_DONE');
      const { toast, button } = await shown();

      button.focus();
      expect(document.activeElement).toBe(toast);
      await closes(toast, 'undo');

      expect(document.activeElement).toBe(field);
    });

    it('gives it back past the guard through which it has left a dialog', async () => {
      const uiToast = createService();
      field.focus();
      void uiToast.showUndoToast('RESET_DONE');
      const { toast, button } = await shown();
      const guard = document.createElement('div');
      guard.tabIndex = 0;
      guard.setAttribute('aria-hidden', 'true');
      form.append(guard);

      guard.focus();
      button.focus();
      await closes(toast, 'cancel');

      expect(document.activeElement).toBe(field);
    });

    it('leaves the focus where somebody has gone with it meanwhile', async () => {
      const uiToast = createService();
      const other = document.createElement('input');
      form.append(other);
      field.focus();
      void uiToast.showUndoToast('RESET_DONE');
      const { toast, button } = await shown();

      button.focus();
      other.focus();
      await closes(toast, 'timeout');

      expect(document.activeElement).toBe(other);
    });
  });

  describe('an undo toast for a screen', () => {
    it('closes without Undo when the screen closes', async () => {
      const uiToast = createService();
      const injector = createEnvironmentInjector(
        [],
        TestBed.inject(EnvironmentInjector),
      );

      const undone = uiToast.showUndoToast('RESET_DONE', undefined, {
        until: injector.get(DestroyRef),
      });
      await drainMicrotasks();
      injector.destroy();

      expect(await undone).toBeFalse();
    });

    it('leaves the screen alone once the toast is gone', async () => {
      const uiToast = createService();
      const injector = createEnvironmentInjector(
        [],
        TestBed.inject(EnvironmentInjector),
      );
      const until = injector.get(DestroyRef);

      const undone = uiToast.showUndoToast('RESET_DONE', undefined, { until });
      await drainMicrotasks();
      toasts[0].close('undo');
      expect(await undone).toBeTrue();
      const dismiss = spyOn(toasts[0], 'dismiss');
      injector.destroy();

      expect(dismiss).not.toHaveBeenCalled();
    });

    it('stands above what is there as it is shown, where a function says so', async () => {
      const uiToast = createService();
      const foot = (height: number) => {
        const element = document.createElement('div');
        element.style.cssText = `position: fixed; inset: auto 0 0; height: ${height}px`;
        document.body.append(element);
        return element;
      };
      const before = foot(150);
      let now = before;

      try {
        void uiToast.showUndoToast('RESET_DONE', undefined, {
          above: () => now,
        });
        // The page draws its foot anew right after the call.
        now = foot(210);
        await drainMicrotasks();

        expect(toasts[0].style.getPropertyValue('--bq-toast-bottom')).toBe(
          '222px',
        );
      } finally {
        before.remove();
        now.remove();
      }
    });

    it('shows no toast for a screen that is already closed', async () => {
      const uiToast = createService();
      const injector = createEnvironmentInjector(
        [],
        TestBed.inject(EnvironmentInjector),
      );
      const until = injector.get(DestroyRef);
      injector.destroy();

      expect(
        await uiToast.showUndoToast('RESET_DONE', undefined, { until }),
      ).toBeFalse();
      expect(toasts.filter((toast) => toast.present.calls.any())).toEqual([]);
    });

    it('shows no toast for a screen that closes while the toast is made', async () => {
      const uiToast = createService();
      const injector = createEnvironmentInjector(
        [],
        TestBed.inject(EnvironmentInjector),
      );
      const controller = TestBed.inject(ToastController);
      const create = controller.create.bind(controller);
      spyOn(controller, 'create').and.callFake((options) => {
        injector.destroy();
        return create(options);
      });

      expect(
        await uiToast.showUndoToast('RESET_DONE', undefined, {
          until: injector.get(DestroyRef),
        }),
      ).toBeFalse();
      expect(toasts[0].present).not.toHaveBeenCalled();
    });
  });

  describe('with a screen reader', () => {
    let stateChange: StateChangeListener | undefined;

    function screenReader(
      enabled: Promise<{ value: boolean }>,
    ): ScreenReaderSource {
      stateChange = undefined;
      return {
        speak: jasmine.createSpy('speak'),
        isEnabled: jasmine.createSpy('isEnabled').and.returnValue(enabled),
        addListener: jasmine
          .createSpy('addListener')
          .and.callFake((_event: string, listener: StateChangeListener) => {
            stateChange = listener;
            return Promise.resolve({ remove: () => Promise.resolve() });
          }),
      };
    }

    async function infoToastsLast(
      uiToast: UIToast,
      time: number,
    ): Promise<void> {
      void uiToast.showInfoToast('TOAST_BREW_ADDED_SUCCESSFULLY');
      await drainMicrotasks();
      const toast = toasts.at(-1);
      await advance(time - 1);
      expect(toast.closedWith).toBeUndefined();
      await advance(1);
      expect(toast.closedWith).toBe('timeout');
    }

    it('keeps the short duration where the state is not known (web)', async () => {
      await infoToastsLast(createService(null), INFO_TOAST_DURATION_MS);
    });

    it('shows info toasts longer while it is on, and follows it', async () => {
      const uiToast = createService(
        screenReader(Promise.resolve({ value: true })),
      );
      await drainMicrotasks();
      await infoToastsLast(uiToast, INFO_TOAST_DURATION_SCREEN_READER_MS);

      stateChange({ value: false });
      await infoToastsLast(uiToast, INFO_TOAST_DURATION_MS);

      stateChange({ value: true });
      await infoToastsLast(uiToast, INFO_TOAST_DURATION_SCREEN_READER_MS);
    });

    it('tells in seconds how long Undo is offered, off and on', async () => {
      const uiToast = createService(
        screenReader(Promise.resolve({ value: false })),
      );
      await drainMicrotasks();
      expect(uiToast.undoSeconds()).toBe(UNDO_TOAST_MS / 1000);

      stateChange({ value: true });
      expect(uiToast.undoSeconds()).toBe(UNDO_TOAST_SCREEN_READER_MS / 1000);
    });

    it('keeps the undo toast longer while it is on', async () => {
      const uiToast = createService(
        screenReader(Promise.resolve({ value: true })),
      );
      await drainMicrotasks();

      void uiToast.showUndoToast('RESET_DONE');
      await drainMicrotasks();

      await advance(UNDO_TOAST_SCREEN_READER_MS - 1);
      expect(toasts[0].closedWith).toBeUndefined();
      await advance(1);
      expect(toasts[0].closedWith).toBe('timeout');
    });

    it('does not change the duration of the automatic save countdown', async () => {
      const uiToast = createService(
        screenReader(Promise.resolve({ value: true })),
      );
      await drainMicrotasks();

      void uiToast.showAutomaticSaveTimer(3, new AbortController().signal);
      await drainMicrotasks();

      expect(toasts[0].duration).toBe(3000);
      toasts[0].close('cancel');
      await advance(3000);
    });
  });
});
