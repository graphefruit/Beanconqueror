import {
  afterNextRender,
  DestroyRef,
  DOCUMENT,
  inject,
  InjectionToken,
  Injector,
  Service,
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';

import { SplashScreen, SplashScreenPlugin } from '@capacitor/splash-screen';
import { filter, take } from 'rxjs/operators';

import { UILog } from '../uiLog';

/**
 * After this the splash screen goes even if the start shows nothing yet. The
 * start waits 15 s for an answer of the database before it asks the user; a
 * splash screen that went earlier left an empty page until then.
 */
export const LONGEST_SPLASH_MS = 20_000;

/** Capacitor plugin proxies cannot be spied on; unit tests replace this. */
export const SPLASH_SCREEN = new InjectionToken<
  Pick<SplashScreenPlugin, 'hide'>
>('SPLASH_SCREEN', { providedIn: 'root', factory: () => SplashScreen });

/**
 * Hides the splash screen once the first page is rendered: every route waits
 * for the app to be ready (app.routes.ts), so hidden earlier it left an empty
 * screen in between. Earlier when a dialog of the start opens (database,
 * backup, welcome, errors), which the splash screen would cover, and at the
 * latest after LONGEST_SPLASH_MS, so a start that hangs is not hidden behind it.
 */
@Service()
export class StartSplashService {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly uiLog = inject(UILog);
  private readonly splashScreen = inject(SPLASH_SCREEN);

  private markShown: () => void = () => undefined;
  /** Resolves once the splash screen is gone; never rejects. */
  public readonly shown = new Promise<void>((resolve) => {
    this.markShown = resolve;
  });
  private hiding?: Promise<void>;
  /** Ends the timer and the listeners that wait to hide it. */
  private stopWaiting: () => void = () => undefined;

  public start(): void {
    const timer = setTimeout(() => void this.hide(), LONGEST_SPLASH_MS);
    // Every Ionic overlay sends it before it presents.
    this.document.addEventListener('willPresent', this.onPresent, true);
    const firstPage = this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        take(1),
      )
      .subscribe(() =>
        afterNextRender(() => void this.hide(), { injector: this.injector }),
      );
    this.stopWaiting = () => {
      clearTimeout(timer);
      this.document.removeEventListener('willPresent', this.onPresent, true);
      firstPage.unsubscribe();
    };
    this.destroyRef.onDestroy(() => this.stopWaiting());
  }

  private readonly onPresent = (): void => {
    void this.hide();
  };

  private hide(): Promise<void> {
    this.hiding ??= this.__hide();
    return this.hiding;
  }

  private async __hide(): Promise<void> {
    this.stopWaiting();
    try {
      await this.splashScreen.hide();
    } catch (ex) {
      this.uiLog.info('Splash screen could not be hidden', ex);
    }
    this.markShown();
  }
}
