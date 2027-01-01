import { effect, Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SystemBarsStyle, SystemBarType } from '@capacitor/core';
import { KeyboardStyle } from '@capacitor/keyboard';
import { Style } from '@capacitor/status-bar';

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
  let blackAndWhite: boolean;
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
    blackAndWhite = false;

    tokens = document.createElement('style');
    tokens.textContent = `
      :root { --bq-system-bar-light: ${LIGHT_BAR}; --bq-system-bar-dark: ${DARK_BAR}; --bq-head: ${LIGHT_HEAD}; }
      :root.ion-palette-dark { --bq-head: ${DARK_HEAD}; }
      :root[data-pref-black-and-white='true'] { --bq-system-bar-light: #ffffff; --bq-system-bar-dark: #000000; --bq-head: #ffffff; }
      :root.ion-palette-dark[data-pref-black-and-white='true'] { --bq-head: #000000; }`;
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
          useValue: {
            getSettings: () => ({
              theme_mode: themeMode,
              black_and_white: blackAndWhite,
            }),
          },
        },
      ],
    });
    service = TestBed.inject(ThemeService);
  });

  afterEach(() => {
    tokens.remove();
    metas.forEach((meta) => meta.remove());
    document.documentElement.classList.remove('ion-palette-dark');
    document.documentElement.removeAttribute('data-pref-black-and-white');
  });

  /**
   * The status bar has the colour of the head and light signs, whatever the mode; what else
   * the system draws follows the page.
   */
  function expectBars(mode: 'light' | 'dark'): void {
    const head = mode === 'light' ? LIGHT_HEAD : DARK_HEAD;
    const page = mode === 'light' ? LIGHT_BAR : DARK_BAR;
    expect(statusBar.setStyle.calls.mostRecent().args).toEqual([
      { style: Style.Dark },
    ]);
    expect(statusBar.setBackgroundColor.calls.mostRecent().args).toEqual([
      { color: head },
    ]);
    expectSystemBars(
      mode === 'light' ? SystemBarsStyle.Light : SystemBarsStyle.Dark,
    );
    if (platform === 'android') {
      expect(edgeToEdge.setStatusBarColor.calls.mostRecent().args).toEqual([
        { color: head },
      ]);
      expect(edgeToEdge.setNavigationBarColor.calls.mostRecent().args).toEqual([
        { color: page },
      ]);
      // The strip beside a display cutout shows what lies behind the web view.
      expect(
        androidNativeCalls.setBackgroundColor.calls.mostRecent().args,
      ).toEqual([{ color: page }]);
    }
  }

  /** The status bar never hears of dark signs; the navigation bar takes this style. */
  function expectSystemBars(style: SystemBarsStyle): void {
    expect(systemBars.setStyle).toHaveBeenCalledWith({
      style: SystemBarsStyle.Dark,
      bar: SystemBarType.StatusBar,
    });
    expect(systemBars.setStyle).not.toHaveBeenCalledWith({
      style: SystemBarsStyle.Light,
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

  it('colours the status bar as the dark head in light mode, too, and the navigation bar as the page', async () => {
    await service.adjustTheme();

    expectBars('light');
    expect(keyboard.setStyle).not.toHaveBeenCalled();
    expect(service.isDarkMode()).toBeFalse();
    expect(
      document.documentElement.classList.contains('ion-palette-dark'),
    ).toBeFalse();
  });

  it('has light signs on both bars in dark mode', async () => {
    themeMode = THEME_MODE_ENUM.DARK;
    await service.adjustTheme();

    expectBars('dark');
    expect(service.isDarkMode()).toBeTrue();
    expect(
      document.documentElement.classList.contains('ion-palette-dark'),
    ).toBeTrue();
  });

  it('follows the device appearance on native platforms', async () => {
    themeMode = THEME_MODE_ENUM.DEVICE;
    systemDark = true;
    await service.adjustTheme();
    expectBars('dark');

    systemDark = false;
    await service.adjustTheme();
    expectBars('light');
  });

  it('restyles the bars when the device appearance changes at runtime', async () => {
    platform = 'ios';
    themeMode = THEME_MODE_ENUM.DEVICE;
    await service.initialize();
    expectBars('light');
    expect(colorSchemeListeners.length).toBe(1);

    statusBar.setBackgroundColor.calls.reset();
    systemDark = true;
    colorSchemeListeners[0]();
    await new Promise((resolve) => setTimeout(resolve));

    expectBars('dark');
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
      color: DARK_HEAD,
    });
  });

  it('styles status bar and keyboard on iOS without the Android plugin', async () => {
    platform = 'ios';
    themeMode = THEME_MODE_ENUM.DARK;
    await service.adjustTheme();

    expectBars('dark');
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

    expectBars('dark');
  });

  it('points every theme-color tag at the applied mode, whatever the system scheme', async () => {
    platform = 'web';
    themeMode = THEME_MODE_ENUM.DARK;
    await service.adjustTheme();
    expect(metas.map((meta) => meta.content)).toEqual([DARK_HEAD, DARK_HEAD]);

    themeMode = THEME_MODE_ENUM.LIGHT;
    await service.adjustTheme();
    expect(metas.map((meta) => meta.content)).toEqual([LIGHT_HEAD, LIGHT_HEAD]);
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
    tokens.textContent =
      ':root { --bq-system-bar-dark: rgb(1 2 3); --bq-head: rgb(1 2 3); }';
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

  describe('in black and white', () => {
    const attribute = () =>
      document.documentElement.getAttribute('data-pref-black-and-white');

    /** Every call to the system since the last reset, by plugin. */
    function callsToTheSystem(): unknown[] {
      const calls = [
        statusBar.setStyle,
        statusBar.setBackgroundColor,
        systemBars.setStyle,
        edgeToEdge.setStatusBarColor,
        edgeToEdge.setNavigationBarColor,
        androidNativeCalls.setBackgroundColor,
        keyboard.setStyle,
      ].map((spy) => {
        const args = (spy as jasmine.Spy).calls.allArgs();
        (spy as jasmine.Spy).calls.reset();
        return args;
      });
      return calls;
    }

    beforeEach(() => {
      blackAndWhite = true;
    });

    for (const { mode, color, style, systemBarsStyle, signs } of [
      {
        mode: THEME_MODE_ENUM.LIGHT,
        color: '#ffffff',
        style: Style.Light,
        systemBarsStyle: SystemBarsStyle.Light,
        signs: 'dark signs on white bars in light mode',
      },
      {
        mode: THEME_MODE_ENUM.DARK,
        color: '#000000',
        style: Style.Dark,
        systemBarsStyle: SystemBarsStyle.Dark,
        signs: 'light signs on black bars in dark mode',
      },
    ]) {
      it(`has ${signs}`, async () => {
        themeMode = mode;
        await service.adjustTheme();

        expect(attribute()).toBe('true');
        expect(service.blackAndWhite()).toBeTrue();
        expect(callsToTheSystem()).toEqual([
          [[{ style }]],
          [[{ color }]],
          [
            [{ style: systemBarsStyle, bar: SystemBarType.StatusBar }],
            [{ style: systemBarsStyle, bar: SystemBarType.NavigationBar }],
          ],
          [[{ color }]],
          [[{ color }]],
          [[{ color }]],
          [],
        ]);
        expect(metas.map((meta) => meta.content)).toEqual([color, color]);
      });
    }

    it('has dark signs on an iPhone, too', async () => {
      platform = 'ios';
      await service.adjustTheme();

      expect(callsToTheSystem()).toEqual([
        [[{ style: Style.Light }]],
        [[{ color: '#ffffff' }]],
        [[{ style: SystemBarsStyle.Light, bar: SystemBarType.StatusBar }]],
        [],
        [],
        [],
        [[{ style: KeyboardStyle.Light }]],
      ]);
    });

    it('comes and goes while the app runs, and leaves the bars as they were before', async () => {
      blackAndWhite = false;
      await service.initialize();
      expect(attribute()).not.toBe('true');
      expect(service.blackAndWhite()).toBeFalse();
      const coloured = callsToTheSystem();

      blackAndWhite = true;
      await service.adjustTheme();
      expect(attribute()).toBe('true');
      expect(callsToTheSystem()).not.toEqual(coloured);

      blackAndWhite = false;
      await service.adjustTheme();
      expect(attribute()).not.toBe('true');
      expect(service.blackAndWhite()).toBeFalse();
      expect(callsToTheSystem()).toEqual(coloured);
    });

    it('stays when the device appearance changes', async () => {
      themeMode = THEME_MODE_ENUM.DEVICE;
      await service.initialize();

      systemDark = true;
      colorSchemeListeners[0]();
      await new Promise((resolve) => setTimeout(resolve));

      expect(attribute()).toBe('true');
      expect(metas.map((meta) => meta.content)).toEqual(['#000000', '#000000']);
    });

    it('is signalled after the page has its new tokens', async () => {
      platform = 'web';
      blackAndWhite = false;
      await service.initialize();
      const seen: [boolean, boolean, string][] = [];
      const watcher = effect(
        () => {
          seen.push([
            service.blackAndWhite(),
            service.dark(),
            getComputedStyle(document.documentElement).getPropertyValue(
              '--bq-head',
            ),
          ]);
        },
        { injector: TestBed.inject(Injector) },
      );
      TestBed.tick();

      blackAndWhite = true;
      themeMode = THEME_MODE_ENUM.DARK;
      await service.adjustTheme();
      TestBed.tick();

      expect(seen).toEqual([
        [false, false, LIGHT_HEAD],
        [true, true, '#000000'],
      ]);
      watcher.destroy();
    });
  });
});
