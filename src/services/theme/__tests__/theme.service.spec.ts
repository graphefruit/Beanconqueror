import {
  createEnvironmentInjector,
  DestroyRef,
  effect,
  EnvironmentInjector,
  Injector,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SystemBarsStyle, SystemBarType } from '@capacitor/core';
import { KeyboardStyle } from '@capacitor/keyboard';
import { Style } from '@capacitor/status-bar';
import { BehaviorSubject } from 'rxjs';

import { THEME_MODE_ENUM } from '../../../enums/settings/themeMode';
import { createMockUILog } from '../../../test-utils';
import { UILog } from '../../uiLog';
import { UISettingsStorage } from '../../uiSettingsStorage';
import { THEME_PLUGINS, ThemePlugins } from '../theme-plugins';
import { ThemeService } from '../theme.service';

// Stand-ins for the token values; the unit test checks that the service passes
// on whatever the stylesheet defines (the e2e suite checks the real colours).
const LIGHT_BAR = '#eeddcc';
const DARK_BAR = '#221100';
const LIGHT_HEAD = '#443322';
const DARK_HEAD = '#110000';

describe('ThemeService', () => {
  let platform: string;
  let systemDark: boolean;
  let colorSchemeListeners: (() => void)[];
  let themeMode: THEME_MODE_ENUM;
  let statusBar: jasmine.SpyObj<ThemePlugins['statusBar']>;
  let systemBars: jasmine.SpyObj<ThemePlugins['systemBars']>;
  let edgeToEdge: jasmine.SpyObj<ThemePlugins['edgeToEdge']>;
  let androidNativeCalls: jasmine.SpyObj<ThemePlugins['androidNativeCalls']>;
  let keyboard: jasmine.SpyObj<ThemePlugins['keyboard']>;
  let tokens: HTMLStyleElement;
  let metas: HTMLMetaElement[];
  let service: ThemeService;
  let uiLog: ReturnType<typeof createMockUILog>;

  function addMeta(media: string): HTMLMetaElement {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.media = media;
    meta.content = 'initial';
    document.head.appendChild(meta);
    return meta;
  }

  beforeEach(() => {
    platform = 'android';
    systemDark = false;
    colorSchemeListeners = [];
    themeMode = THEME_MODE_ENUM.LIGHT;

    tokens = document.createElement('style');
    tokens.textContent = `
      :root { --bq-system-bar-light: ${LIGHT_BAR}; --bq-system-bar-dark: ${DARK_BAR}; --bq-head: ${LIGHT_HEAD}; }
      :root.ion-palette-dark { --bq-head: ${DARK_HEAD}; }`;
    document.head.appendChild(tokens);
    metas = [
      addMeta('(prefers-color-scheme: light)'),
      addMeta('(prefers-color-scheme: dark)'),
    ];

    statusBar = jasmine.createSpyObj('StatusBar', {
      setStyle: Promise.resolve(),
      setBackgroundColor: Promise.resolve(),
    });
    systemBars = jasmine.createSpyObj('SystemBars', {
      setStyle: Promise.resolve(),
    });
    edgeToEdge = jasmine.createSpyObj('EdgeToEdge', {
      setStatusBarColor: Promise.resolve(),
      setNavigationBarColor: Promise.resolve(),
    });
    androidNativeCalls = jasmine.createSpyObj('BCAndroidNativeCalls', {
      setBackgroundColor: Promise.resolve(),
    });
    keyboard = jasmine.createSpyObj('Keyboard', {
      setStyle: Promise.resolve(),
    });
    uiLog = createMockUILog();
    const fakes: ThemePlugins = {
      getPlatform: () => platform,
      colorScheme: {
        get matches() {
          return systemDark;
        },
        addEventListener: ((type: string, listener: () => void) => {
          expect(type).toBe('change');
          colorSchemeListeners.push(listener);
        }) as MediaQueryList['addEventListener'],
      },
      statusBar,
      systemBars,
      edgeToEdge,
      androidNativeCalls,
      keyboard,
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: THEME_PLUGINS, useValue: fakes },
        { provide: UILog, useValue: uiLog },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => ({ theme_mode: themeMode }) },
        },
      ],
    });
    service = TestBed.inject(ThemeService);
  });

  afterEach(() => {
    tokens.remove();
    metas.forEach((meta) => meta.remove());
    document.documentElement.classList.remove('ion-palette-dark');
  });

  function expectBars(color: string, iconStyle: 'dark-icons' | 'light-icons') {
    // Style.Light / SystemBarsStyle.Light: dark icons on a light bar.
    const style = iconStyle === 'dark-icons' ? Style.Light : Style.Dark;
    expect(statusBar.setStyle).toHaveBeenCalledWith({ style });
    expect(statusBar.setBackgroundColor).toHaveBeenCalledWith({ color });
    expectSystemBars(
      iconStyle === 'dark-icons' ? SystemBarsStyle.Light : SystemBarsStyle.Dark,
    );
  }

  /** Each bar that the system has is told this style. */
  function expectSystemBars(style: SystemBarsStyle): void {
    expect(systemBars.setStyle).toHaveBeenCalledWith({
      style,
      bar: SystemBarType.StatusBar,
    });
    const navigationBar = { style, bar: SystemBarType.NavigationBar };
    if (platform === 'android') {
      expect(systemBars.setStyle).toHaveBeenCalledWith(navigationBar);
    } else {
      // An iPhone has none, and would take its style for the status bar.
      expect(systemBars.setStyle).not.toHaveBeenCalledWith(navigationBar);
    }
  }

  it('gives Android cream bars with dark icons in light mode', async () => {
    await service.adjustTheme();

    expectBars(LIGHT_BAR, 'dark-icons');
    expect(edgeToEdge.setStatusBarColor).toHaveBeenCalledWith({
      color: LIGHT_BAR,
    });
    expect(edgeToEdge.setNavigationBarColor).toHaveBeenCalledWith({
      color: LIGHT_BAR,
    });
    // The strip beside a display cutout shows what lies behind the web view.
    expect(androidNativeCalls.setBackgroundColor).toHaveBeenCalledWith({
      color: LIGHT_BAR,
    });
    expect(keyboard.setStyle).not.toHaveBeenCalled();
    expect(service.isDarkMode()).toBeFalse();
    expect(
      document.documentElement.classList.contains('ion-palette-dark'),
    ).toBeFalse();
  });

  it('gives Android espresso bars with light icons in dark mode', async () => {
    themeMode = THEME_MODE_ENUM.DARK;
    await service.adjustTheme();

    expectBars(DARK_BAR, 'light-icons');
    expect(edgeToEdge.setStatusBarColor).toHaveBeenCalledWith({
      color: DARK_BAR,
    });
    expect(edgeToEdge.setNavigationBarColor).toHaveBeenCalledWith({
      color: DARK_BAR,
    });
    expect(androidNativeCalls.setBackgroundColor).toHaveBeenCalledWith({
      color: DARK_BAR,
    });
    expect(service.isDarkMode()).toBeTrue();
    expect(
      document.documentElement.classList.contains('ion-palette-dark'),
    ).toBeTrue();
  });

  it('follows the device appearance on native platforms', async () => {
    themeMode = THEME_MODE_ENUM.DEVICE;
    systemDark = true;
    await service.adjustTheme();
    expectBars(DARK_BAR, 'light-icons');

    systemDark = false;
    await service.adjustTheme();
    expectBars(LIGHT_BAR, 'dark-icons');
    expect(statusBar.setBackgroundColor.calls.mostRecent().args[0]).toEqual({
      color: LIGHT_BAR,
    });
  });

  it('restyles the bars when the device appearance changes at runtime', async () => {
    platform = 'ios';
    themeMode = THEME_MODE_ENUM.DEVICE;
    await service.initialize();
    expectBars(LIGHT_BAR, 'dark-icons');
    expect(colorSchemeListeners.length).toBe(1);

    statusBar.setBackgroundColor.calls.reset();
    systemDark = true;
    colorSchemeListeners[0]();
    await new Promise((resolve) => setTimeout(resolve));

    expectBars(DARK_BAR, 'light-icons');
    expect(service.isDarkMode()).toBeTrue();
    expect(
      document.documentElement.classList.contains('ion-palette-dark'),
    ).toBeTrue();
  });

  it('signals a change of the device appearance after the palette class is set', async () => {
    platform = 'web';
    themeMode = THEME_MODE_ENUM.DEVICE;
    await service.initialize();
    expect(service.dark()).toBeFalse();

    const seen: boolean[] = [];
    const watcher = effect(
      () => {
        seen.push(
          service.dark() ===
            document.documentElement.classList.contains('ion-palette-dark'),
        );
      },
      { injector: TestBed.inject(Injector) },
    );
    TestBed.tick();
    systemDark = true;
    colorSchemeListeners[0]();
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();

    expect(service.dark()).toBeTrue();
    expect(seen).toEqual([true, true]);
    watcher.destroy();
  });

  it('keeps the chosen mode when the device appearance changes', async () => {
    themeMode = THEME_MODE_ENUM.LIGHT;
    await service.initialize();

    systemDark = true;
    colorSchemeListeners[0]();
    await new Promise((resolve) => setTimeout(resolve));

    expect(service.isDarkMode()).toBeFalse();
    expect(statusBar.setBackgroundColor).not.toHaveBeenCalledWith({
      color: DARK_BAR,
    });
  });

  it('styles status bar and keyboard on iOS without the Android plugin', async () => {
    platform = 'ios';
    themeMode = THEME_MODE_ENUM.DARK;
    await service.adjustTheme();

    expectBars(DARK_BAR, 'light-icons');
    expect(keyboard.setStyle).toHaveBeenCalledWith({
      style: KeyboardStyle.Dark,
    });
    expect(edgeToEdge.setStatusBarColor).not.toHaveBeenCalled();
    expect(edgeToEdge.setNavigationBarColor).not.toHaveBeenCalled();
    expect(androidNativeCalls.setBackgroundColor).not.toHaveBeenCalled();
  });

  it('applies the system appearance before the settings are loaded', async () => {
    systemDark = true;
    await service.initializeBeforeAppReady();

    expectBars(DARK_BAR, 'light-icons');
  });

  it('points every theme-color tag at the applied mode, whatever the system scheme', async () => {
    platform = 'web';
    themeMode = THEME_MODE_ENUM.DARK;
    await service.adjustTheme();
    expect(metas.map((meta) => meta.content)).toEqual([DARK_BAR, DARK_BAR]);

    themeMode = THEME_MODE_ENUM.LIGHT;
    await service.adjustTheme();
    expect(metas.map((meta) => meta.content)).toEqual([LIGHT_BAR, LIGHT_BAR]);
  });

  it('goes on with the other bars when the system refuses one of the calls', async () => {
    statusBar.setStyle.and.rejectWith(new Error('not implemented'));

    await expectAsync(service.initialize()).toBeResolved();

    expect(edgeToEdge.setNavigationBarColor).toHaveBeenCalledOnceWith({
      color: LIGHT_BAR,
    });
    expect(uiLog.error).toHaveBeenCalledTimes(1);
  });

  it('makes no native calls on the web', async () => {
    platform = 'web';
    await service.adjustTheme();

    expect(statusBar.setStyle).not.toHaveBeenCalled();
    expect(systemBars.setStyle).not.toHaveBeenCalled();
    expect(edgeToEdge.setStatusBarColor).not.toHaveBeenCalled();
  });

  it('keeps the bar colour and still sets readable icons when the token is no hex colour', async () => {
    tokens.textContent = ':root { --bq-system-bar-dark: rgb(1 2 3); }';
    themeMode = THEME_MODE_ENUM.DARK;
    await service.adjustTheme();

    expect(statusBar.setStyle).toHaveBeenCalledWith({ style: Style.Dark });
    expectSystemBars(SystemBarsStyle.Dark);
    expect(statusBar.setBackgroundColor).not.toHaveBeenCalled();
    expect(edgeToEdge.setStatusBarColor).not.toHaveBeenCalled();
    expect(edgeToEdge.setNavigationBarColor).not.toHaveBeenCalled();
    expect(androidNativeCalls.setBackgroundColor).not.toHaveBeenCalled();
    expect(metas.map((meta) => meta.content)).toEqual(['initial', 'initial']);
  });

  describe('under the dark head of a screen', () => {
    const screens: EnvironmentInjector[] = [];

    afterEach(() => {
      for (const screen of screens.splice(0)) {
        screen.destroy();
      }
    });

    /** Opens a screen that asks for a dark status bar, for as long as it is in front. */
    function openScreen(inFront?: BehaviorSubject<boolean>): { close(): void } {
      const screen = createEnvironmentInjector(
        [],
        TestBed.inject(EnvironmentInjector),
      );
      screens.push(screen);
      service.darkenStatusBar(screen.get(DestroyRef), inFront);
      return {
        close: () => {
          screens.splice(screens.indexOf(screen), 1);
          screen.destroy();
        },
      };
    }

    function forgetCalls(): void {
      for (const plugin of [
        statusBar,
        systemBars,
        edgeToEdge,
        androidNativeCalls,
        keyboard,
      ]) {
        for (const call of Object.values(plugin) as jasmine.Spy[]) {
          call.calls.reset();
        }
      }
    }

    /** The status bar alone has been told something, and nothing but this. */
    function expectStatusBar(color: string, style: Style): void {
      expect(statusBar.setStyle).toHaveBeenCalledOnceWith({ style });
      expect(statusBar.setBackgroundColor).toHaveBeenCalledOnceWith({ color });
      expect(systemBars.setStyle).toHaveBeenCalledOnceWith({
        style:
          style === Style.Dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
        bar: SystemBarType.StatusBar,
      });
      expect(edgeToEdge.setStatusBarColor.calls.allArgs()).toEqual(
        platform === 'android' ? [[{ color }]] : [],
      );
      expect(metas.map((meta) => meta.content)).toEqual([color, color]);
      expect(edgeToEdge.setNavigationBarColor).not.toHaveBeenCalled();
      expect(androidNativeCalls.setBackgroundColor).not.toHaveBeenCalled();
      expect(keyboard.setStyle).not.toHaveBeenCalled();
    }

    function headReachesTheTop(): boolean {
      return document.documentElement.classList.contains('bq-dark-status-bar');
    }

    for (const system of ['android', 'ios']) {
      it(`has its colour and light signs, and gives them back with the screen (${system})`, async () => {
        platform = system;
        await service.adjustTheme();
        forgetCalls();

        const screen = openScreen();
        expectStatusBar(LIGHT_HEAD, Style.Dark);
        expect(headReachesTheTop()).toBeTrue();

        forgetCalls();
        screen.close();
        expectStatusBar(LIGHT_BAR, Style.Light);
        expect(headReachesTheTop()).toBeFalse();
      });
    }

    it('is darker still in dark mode', async () => {
      themeMode = THEME_MODE_ENUM.DARK;
      await service.adjustTheme();
      forgetCalls();

      const screen = openScreen();
      expectStatusBar(DARK_HEAD, Style.Dark);

      forgetCalls();
      screen.close();
      expectStatusBar(DARK_BAR, Style.Dark);
    });

    it('stays dark until the last of two such screens is gone', async () => {
      await service.adjustTheme();
      const below = openScreen();
      forgetCalls();

      const above = openScreen();
      above.close();
      expect(statusBar.setStyle).not.toHaveBeenCalled();
      expect(headReachesTheTop()).toBeTrue();

      below.close();
      expectStatusBar(LIGHT_BAR, Style.Light);
    });

    it('is that of the page while another one lies over the screen', async () => {
      await service.adjustTheme();
      forgetCalls();
      const inFront = new BehaviorSubject(false);
      const screen = openScreen(inFront);
      expect(statusBar.setStyle).not.toHaveBeenCalled();

      inFront.next(true);
      expectStatusBar(LIGHT_HEAD, Style.Dark);

      forgetCalls();
      inFront.next(false);
      expectStatusBar(LIGHT_BAR, Style.Light);

      forgetCalls();
      screen.close();
      inFront.next(true);
      expect(statusBar.setStyle).not.toHaveBeenCalled();
      expect(headReachesTheTop()).toBeFalse();
    });

    it('stays dark when the mode changes, and the bar below follows the mode', async () => {
      await service.adjustTheme();
      openScreen();

      for (const [mode, page, pageStyle, head] of [
        [THEME_MODE_ENUM.DARK, DARK_BAR, SystemBarsStyle.Dark, DARK_HEAD],
        [THEME_MODE_ENUM.LIGHT, LIGHT_BAR, SystemBarsStyle.Light, LIGHT_HEAD],
      ] as const) {
        themeMode = mode;
        forgetCalls();
        await service.adjustTheme();

        // The status bar never hears of the page, not for a moment.
        expect(statusBar.setStyle).toHaveBeenCalledOnceWith({
          style: Style.Dark,
        });
        expect(statusBar.setBackgroundColor).toHaveBeenCalledOnceWith({
          color: head,
        });
        expect(edgeToEdge.setStatusBarColor).toHaveBeenCalledOnceWith({
          color: head,
        });
        expect(systemBars.setStyle.calls.allArgs()).toEqual(
          jasmine.arrayWithExactContents([
            [{ style: SystemBarsStyle.Dark, bar: SystemBarType.StatusBar }],
            [{ style: pageStyle, bar: SystemBarType.NavigationBar }],
          ]),
        );
        expect(metas.map((meta) => meta.content)).toEqual([head, head]);
        expect(edgeToEdge.setNavigationBarColor).toHaveBeenCalledOnceWith({
          color: page,
        });
        expect(androidNativeCalls.setBackgroundColor).toHaveBeenCalledOnceWith({
          color: page,
        });
      }
    });

    it('colours the bar of a browser and calls nothing native there', async () => {
      platform = 'web';
      await service.adjustTheme();
      const screen = openScreen();

      expect(metas.map((meta) => meta.content)).toEqual([
        LIGHT_HEAD,
        LIGHT_HEAD,
      ]);
      expect(statusBar.setStyle).not.toHaveBeenCalled();
      expect(systemBars.setStyle).not.toHaveBeenCalled();
      expect(edgeToEdge.setStatusBarColor).not.toHaveBeenCalled();

      screen.close();
      expect(metas.map((meta) => meta.content)).toEqual([LIGHT_BAR, LIGHT_BAR]);
    });

    it('goes on when the system refuses a call, and says so in the log', async () => {
      await service.adjustTheme();
      statusBar.setStyle.and.rejectWith(new Error('not implemented'));

      openScreen();
      await new Promise((resolve) => setTimeout(resolve));

      expect(edgeToEdge.setStatusBarColor).toHaveBeenCalledWith({
        color: LIGHT_HEAD,
      });
      expect(uiLog.error).toHaveBeenCalledTimes(1);
    });
  });
});
