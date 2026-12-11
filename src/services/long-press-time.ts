import { inject, InjectionToken, Service, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Platform } from '@ionic/angular';

import { Capacitor } from '@capacitor/core';

import {
  AndroidNativeCalls,
  BCAndroidNativeCalls,
} from '../native/android-native-calls-plugin';
import { pluginMethods } from './capacitorPlugin/plugin-methods';
import { UILog } from './uiLog';

/** The standard of iOS (UILongPressGestureRecognizer), also on the web. */
const STANDARD_MS = 500;

export type LongPressSource = Pick<BCAndroidNativeCalls, 'longPressTimeout'>;

/**
 * The time Android tells, or null on iOS and the web. Capacitor plugin
 * proxies cannot be spied on; unit tests replace this token.
 */
export const LONG_PRESS_SOURCE = new InjectionToken<LongPressSource | null>(
  'LONG_PRESS_SOURCE',
  {
    providedIn: 'root',
    factory: () =>
      Capacitor.getPlatform() === 'android'
        ? pluginMethods(AndroidNativeCalls, 'longPressTimeout')
        : null,
  },
);

/** The time of a long press: what Android tells, else the standard of iOS. */
export function longPressMs(told: number | undefined): number {
  return told !== undefined && told > 0 ? told : STANDARD_MS;
}

/**
 * How long a long press lasts on this device (V5-02): Android's time, which
 * its accessibility settings change, read at start and on every return to
 * the foreground; else 0.5 s.
 */
@Service()
export class LongPressTime {
  private readonly uiLog = inject(UILog);
  private readonly time = signal(longPressMs(undefined));

  public readonly ms = this.time.asReadonly();

  constructor() {
    const source = inject(LONG_PRESS_SOURCE);
    if (source === null) {
      return;
    }
    void this.read(source);
    inject(Platform)
      .resume.pipe(takeUntilDestroyed())
      .subscribe(() => void this.read(source));
  }

  private async read(source: LongPressSource): Promise<void> {
    try {
      const { value } = await source.longPressTimeout();
      this.time.set(longPressMs(value));
    } catch (error) {
      this.uiLog.warn('Long press timeout unavailable', error);
    }
  }
}
