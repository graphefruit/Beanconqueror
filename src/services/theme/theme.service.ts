import { DestroyRef, inject, Service, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { SystemBarsStyle, SystemBarType } from '@capacitor/core';
import { KeyboardStyle } from '@capacitor/keyboard';
import { Style } from '@capacitor/status-bar';
import { Observable, of } from 'rxjs';

import { THEME_MODE_ENUM } from 'src/enums/settings/themeMode';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';
import { THEME_PLUGINS } from './theme-plugins';

interface Theme {
  isDark: boolean;
  statusBarStyle: Style;
  systemBarsStyle: SystemBarsStyle;
  /** Token holding the bar colour of this mode, defined on :root in bq-tokens.scss. */
  systemBarColorToken: string;
  keyboardStyle: KeyboardStyle;
}

// Style.Dark / SystemBarsStyle.Dark mean light icons for a dark bar.
const DarkTheme: Theme = {
  isDark: true,
  statusBarStyle: Style.Dark,
  systemBarsStyle: SystemBarsStyle.Dark,
  systemBarColorToken: '--bq-system-bar-dark',
  keyboardStyle: KeyboardStyle.Dark,
};

const LightTheme: Theme = {
  isDark: false,
  statusBarStyle: Style.Light,
  systemBarsStyle: SystemBarsStyle.Light,
  systemBarColorToken: '--bq-system-bar-light',
  keyboardStyle: KeyboardStyle.Light,
};

/** The dark head of a screen, in the mode that is applied. */
const HEAD_COLOR_TOKEN = '--bq-head';
/** On <html>: an iPhone shows a strip of the page above the app (_bq-blocks.scss). */
const DARK_STATUS_BAR = 'bq-dark-status-bar';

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
  /** The dark heads below the status bar now, one for each screen that asked. */
  private readonly darkHeads = new Set<symbol>();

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

    await this.applyTheme(isDark ? DarkTheme : LightTheme);
  }

  /**
   * Gives the status bar the colour of the dark head of a screen and light signs, in both
   * modes. Every other page has a head in the colour of the page, so the bar goes back to
   * that with the screen, and as long as `inFront` tells that such a page lies over it.
   */
  public darkenStatusBar(
    screen: DestroyRef,
    inFront: Observable<boolean> = of(true),
  ): void {
    const head = Symbol('dark head');
    inFront
      .pipe(takeUntilDestroyed(screen))
      .subscribe((isInFront) => this.noteDarkHead(head, isInFront));
    screen.onDestroy(() => this.noteDarkHead(head, false));
  }

  private noteDarkHead(head: symbol, isInFront: boolean): void {
    const wasDark = this.isUnderDarkHead();
    if (isInFront) {
      this.darkHeads.add(head);
    } else {
      this.darkHeads.delete(head);
    }
    if (this.isUnderDarkHead() !== wasDark) {
      void this.logRefused(this.paintStatusBar());
    }
  }

  private isUnderDarkHead(): boolean {
    return this.darkHeads.size > 0;
  }

  /**
   * Reads the bar colour from the design tokens so status bar, navigation bar
   * and theme-color follow the page colour. Returns undefined when the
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
   * the app setting is known, every tag gets the colour of the applied mode.
   */
  private setThemeColorMeta(color: string) {
    document
      .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
      .forEach((meta) => {
        meta.content = color;
      });
  }

  private async applyTheme(theme: Theme) {
    const promises = [];

    document.documentElement.classList.toggle('ion-palette-dark', theme.isDark);
    // After the class, so a canvas redrawn on the signal reads the new tokens.
    this.darkMode.set(theme.isDark);

    const barColor = this.getSystemBarColor(theme.systemBarColorToken);
    if (barColor) {
      this.setThemeColorMeta(barColor);
    }

    const isAndroid = this.plugins.getPlatform() === 'android';
    const isIOS = this.plugins.getPlatform() === 'ios';
    if (isAndroid || isIOS) {
      // Status bar handling must be done both by the legacy status bar plugin...
      promises.push(
        this.plugins.statusBar.setStyle({ style: theme.statusBarStyle }),
      );
      if (barColor) {
        promises.push(
          this.plugins.statusBar.setBackgroundColor({ color: barColor }),
        );
      }
      // ...and the new SystemBars plugin to work on all supported API levels
      promises.push(
        this.plugins.systemBars.setStyle({ style: theme.systemBarsStyle }),
      );

      if (isAndroid && barColor) {
        // On Android we let the Android-specific edge-to-edge plugin handle the bar colors
        // iOS should just work natively according to documentation.
        promises.push(
          this.plugins.edgeToEdge.setNavigationBarColor({ color: barColor }),
        );
        promises.push(
          this.plugins.edgeToEdge.setStatusBarColor({ color: barColor }),
        );
        // The edge-to-edge plugin leaves the strip beside a display cutout
        // uncoloured; it shows what lies behind the web view.
        promises.push(
          this.plugins.androidNativeCalls.setBackgroundColor({
            color: barColor,
          }),
        );
      }

      // Keyboard
      if (isIOS) {
        promises.push(
          this.plugins.keyboard.setStyle({ style: theme.keyboardStyle }),
        );
      }
    }
    if (this.isUnderDarkHead()) {
      promises.push(...this.paintStatusBar());
    }
    await this.logRefused(promises);
  }

  /** The status bar alone, as the page or the dark head below it. */
  private paintStatusBar(): Promise<void>[] {
    const theme = untracked(this.darkMode) ? DarkTheme : LightTheme;
    const isDark = this.isUnderDarkHead();
    const { statusBarStyle, systemBarsStyle } = isDark ? DarkTheme : theme;
    const color = this.getSystemBarColor(
      isDark ? HEAD_COLOR_TOKEN : theme.systemBarColorToken,
    );
    document.documentElement.classList.toggle(DARK_STATUS_BAR, isDark);
    if (color) {
      this.setThemeColorMeta(color);
    }

    const platform = this.plugins.getPlatform();
    if (platform !== 'android' && platform !== 'ios') {
      return [];
    }
    const { statusBar, systemBars, edgeToEdge } = this.plugins;
    return [
      statusBar.setStyle({ style: statusBarStyle }),
      systemBars.setStyle({
        style: systemBarsStyle,
        bar: SystemBarType.StatusBar,
      }),
      ...(color ? [statusBar.setBackgroundColor({ color })] : []),
      ...(color && platform === 'android'
        ? [edgeToEdge.setStatusBarColor({ color })]
        : []),
    ];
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
