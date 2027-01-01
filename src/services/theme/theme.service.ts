import { inject, Service, signal } from '@angular/core';

import { SystemBarsStyle, SystemBarType } from '@capacitor/core';
import { KeyboardStyle } from '@capacitor/keyboard';
import { Style } from '@capacitor/status-bar';

import { THEME_MODE_ENUM } from 'src/enums/settings/themeMode';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';
import { THEME_PLUGINS } from './theme-plugins';

interface Theme {
  isDark: boolean;
  /** Of the navigation bar, which follows the page. */
  systemBarsStyle: SystemBarsStyle;
  /** Token holding its colour of this mode, defined on :root in bq-tokens.scss. */
  systemBarColorToken: string;
  keyboardStyle: KeyboardStyle;
}

// SystemBarsStyle.Dark means light icons for a dark bar.
const DarkTheme: Theme = {
  isDark: true,
  systemBarsStyle: SystemBarsStyle.Dark,
  systemBarColorToken: '--bq-system-bar-dark',
  keyboardStyle: KeyboardStyle.Dark,
};

const LightTheme: Theme = {
  isDark: false,
  systemBarsStyle: SystemBarsStyle.Light,
  systemBarColorToken: '--bq-system-bar-light',
  keyboardStyle: KeyboardStyle.Light,
};

/**
 * The head of every screen: the status bar goes on from it. Dark in both modes,
 * only in black and white it is white in light mode.
 */
const HEAD_COLOR_TOKEN = '--bq-head';

/** Turns every token into black or white (bq-tokens.scss). */
const BLACK_AND_WHITE_ATTRIBUTE = 'data-pref-black-and-white';

// The native plugins only accept #rrggbb.
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

@Service()
export class ThemeService {
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly plugins = inject(THEME_PLUGINS);
  private readonly uiLog = inject(UILog);

  private readonly darkMode = signal(false);
  /** Whether the dark theme is applied; follows a change of the system scheme at runtime. */
  public readonly dark = this.darkMode.asReadonly();

  private readonly inBlackAndWhite = signal(false);
  /** Whether the page is in black and white only, in light or in dark mode. */
  public readonly blackAndWhite = this.inBlackAndWhite.asReadonly();

  public isDarkMode() {
    return this.darkMode();
  }
  public async initialize() {
    this.plugins.colorScheme.addEventListener('change', () => {
      void this.adjustTheme();
    });

    await this.adjustTheme();
  }

  public async initializeBeforeAppReady() {
    await this.applyTheme(
      this.plugins.colorScheme.matches ? DarkTheme : LightTheme,
      false,
    );
  }

  public async adjustTheme() {
    const settings = this.uiSettingsStorage.getSettings();

    let isDark: boolean;
    switch (settings.theme_mode) {
      case THEME_MODE_ENUM.LIGHT:
        isDark = false;
        break;
      case THEME_MODE_ENUM.DARK:
        isDark = true;
        break;
      case THEME_MODE_ENUM.DEVICE:
        isDark = this.plugins.colorScheme.matches;
        break;
    }

    await this.applyTheme(
      isDark ? DarkTheme : LightTheme,
      settings.black_and_white,
    );
  }

  /**
   * Reads a bar colour from the design tokens, so the status bar and theme-color
   * follow the head, the navigation bar the page. Returns undefined when the
   * stylesheet is missing or the token is no plain hex value; the bars then
   * keep their current colour instead of receiving an invalid one.
   */
  private getSystemBarColor(token: string): string | undefined {
    const value = getComputedStyle(document.documentElement)
      .getPropertyValue(token)
      .trim();
    return HEX_COLOR.test(value) ? value : undefined;
  }

  /**
   * The static theme-color tags in index.html follow the system scheme; once
   * the app setting is known, every tag gets the head colour of the applied mode.
   */
  private setThemeColorMeta(color: string) {
    document
      .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
      .forEach((meta) => {
        meta.content = color;
      });
  }

  private async applyTheme(theme: Theme, blackAndWhite: boolean) {
    const root = document.documentElement;
    root.setAttribute(BLACK_AND_WHITE_ATTRIBUTE, String(blackAndWhite));
    root.classList.toggle('ion-palette-dark', theme.isDark);
    // After both, so a canvas redrawn on a signal reads the new tokens.
    this.darkMode.set(theme.isDark);
    this.inBlackAndWhite.set(blackAndWhite);
    await this.logRefused([
      ...this.paintStatusBar(blackAndWhite && !theme.isDark),
      ...this.paintAroundPage(theme),
    ]);
  }

  /** The status bar: the colour of the head, with light signs unless the head is white. */
  private paintStatusBar(whiteHead: boolean): Promise<void>[] {
    const color = this.getSystemBarColor(HEAD_COLOR_TOKEN);
    if (color) {
      this.setThemeColorMeta(color);
    }

    const platform = this.plugins.getPlatform();
    if (platform !== 'android' && platform !== 'ios') {
      return [];
    }
    const { statusBar, systemBars, edgeToEdge } = this.plugins;
    // The legacy status bar plugin and SystemBars together work on all supported API
    // levels. On Android the edge-to-edge plugin draws the colours.
    return [
      statusBar.setStyle({ style: whiteHead ? Style.Light : Style.Dark }),
      systemBars.setStyle({
        style: whiteHead ? SystemBarsStyle.Light : SystemBarsStyle.Dark,
        bar: SystemBarType.StatusBar,
      }),
      ...(color ? [statusBar.setBackgroundColor({ color })] : []),
      ...(color && platform === 'android'
        ? [edgeToEdge.setStatusBarColor({ color })]
        : []),
    ];
  }

  /** All else that the system draws around the app: it follows the page. */
  private paintAroundPage(theme: Theme): Promise<void>[] {
    const { systemBars, edgeToEdge, androidNativeCalls, keyboard } =
      this.plugins;
    switch (this.plugins.getPlatform()) {
      case 'ios':
        return [keyboard.setStyle({ style: theme.keyboardStyle })];
      case 'android': {
        const color = this.getSystemBarColor(theme.systemBarColorToken);
        return [
          // Not on an iPhone, which would take it for its status bar.
          systemBars.setStyle({
            style: theme.systemBarsStyle,
            bar: SystemBarType.NavigationBar,
          }),
          ...(color
            ? [
                edgeToEdge.setNavigationBarColor({ color }),
                // The edge-to-edge plugin leaves the strip beside a display cutout
                // uncoloured; it shows what lies behind the web view.
                androidNativeCalls.setBackgroundColor({ color }),
              ]
            : []),
        ];
      }
      default:
        return [];
    }
  }

  private async logRefused(calls: Promise<void>[]): Promise<void> {
    // Await all promises at the end only, the plugin calls can happen in parallel.
    // A refused one costs its bar the colour, not the start or an import.
    for (const call of await Promise.allSettled(calls)) {
      if (call.status === 'rejected') {
        this.uiLog.error('Theme - A bar could not be coloured', call.reason);
      }
    }
  }
}
