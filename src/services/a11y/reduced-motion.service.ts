import {
  computed,
  DestroyRef,
  effect,
  inject,
  InjectionToken,
  Service,
  signal,
} from '@angular/core';

import { Chart } from 'chart.js';

import { shouldReduceMotion } from '../../stores/settings/display-rules';
import { SettingsStore } from '../../stores/settings/settings.store';

/** Attribute on the document element that turns off the app's own motion. */
export const REDUCE_MOTION_ATTRIBUTE = 'data-pref-reduce-motion';

/** The part of Ionic's global config this service changes. */
export interface IonicAnimatedConfig {
  set(key: 'animated', value: boolean): void;
}

export interface MotionTargets {
  /** The system's "reduce motion"; null where the browser cannot tell. */
  readonly systemQuery: Pick<
    MediaQueryList,
    'matches' | 'addEventListener' | 'removeEventListener'
  > | null;
  readonly root: HTMLElement;
  /** Ionic sets its config up while the app starts, so it is looked up late. */
  readonly ionicConfig: () => IonicAnimatedConfig | undefined;
  /** Chart.js reads its defaults whenever a chart is drawn or updated. */
  readonly chartDefaults: Pick<typeof Chart.defaults, 'animation'>;
}

/** Browser and Ionic globals, replaced in unit tests. */
export const MOTION_TARGETS = new InjectionToken<MotionTargets>(
  'MOTION_TARGETS',
  {
    providedIn: 'root',
    factory: () => ({
      systemQuery:
        typeof window.matchMedia === 'function'
          ? window.matchMedia('(prefers-reduced-motion: reduce)')
          : null,
      root: document.documentElement,
      ionicConfig: () =>
        (window as Window & { Ionic?: { config?: IonicAnimatedConfig } }).Ionic
          ?.config,
      chartDefaults: Chart.defaults,
    }),
  },
);

/**
 * Whether the app moves less: the system's "reduce motion" or the app's own
 * setting (shouldReduceMotion). Ionic hardly heeds the system setting, so its
 * page changes and overlays are turned off through its global config, which it
 * reads anew for every animation; an overlay's own `animated: true` does not
 * override it. Chart.js animates every chart (the cupping radar grows out of
 * its centre) unless its default is turned off.
 */
@Service()
export class ReducedMotion {
  private readonly targets = inject(MOTION_TARGETS);
  private readonly systemPrefers = signal(
    this.targets.systemQuery?.matches ?? false,
  );
  private readonly settings = inject(SettingsStore).settings;

  public readonly on = computed(() =>
    shouldReduceMotion(this.systemPrefers(), this.settings().reduce_motion),
  );

  public constructor() {
    const query = this.targets.systemQuery;
    if (query) {
      const follow = (event: MediaQueryListEvent) =>
        this.systemPrefers.set(event.matches);
      query.addEventListener('change', follow);
      inject(DestroyRef).onDestroy(() =>
        query.removeEventListener('change', follow),
      );
    }
    // Outward only: the CSS of the app, Ionic's config and Chart.js read the choice.
    const chartAnimation = this.targets.chartDefaults.animation;
    effect(() => {
      const reduce = this.on();
      this.targets.root.setAttribute(REDUCE_MOTION_ATTRIBUTE, String(reduce));
      this.targets.ionicConfig()?.set('animated', !reduce);
      this.targets.chartDefaults.animation = reduce ? false : chartAnimation;
    });
  }
}
