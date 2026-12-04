import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Chart } from 'chart.js';

import { ISettings } from '../../../interfaces/settings/iSettings';
import { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsStore } from '../../../stores/settings/settings.store';
import {
  MOTION_TARGETS,
  MotionTargets,
  REDUCE_MOTION_ATTRIBUTE,
  ReducedMotion,
} from '../reduced-motion.service';

describe('ReducedMotion', () => {
  let systemChange: ((event: MediaQueryListEvent) => void) | undefined;
  let query: jasmine.SpyObj<NonNullable<MotionTargets['systemQuery']>> & {
    matches: boolean;
  };
  let root: HTMLElement;
  let ionicConfig: jasmine.Spy;
  let chartDefaults: MotionTargets['chartDefaults'];
  let settings: ReturnType<typeof signal<DeepReadonly<ISettings>>>;

  function create(
    systemPrefers: boolean | null,
    reduceMotion?: boolean,
  ): ReducedMotion {
    systemChange = undefined;
    query = Object.assign(
      jasmine.createSpyObj('query', [
        'addEventListener',
        'removeEventListener',
      ]),
      { matches: systemPrefers === true },
    );
    query.addEventListener.and.callFake(
      (_type: string, listener: EventListenerOrEventListenerObject) => {
        systemChange = listener as (event: MediaQueryListEvent) => void;
      },
    );
    root = document.createElement('html');
    ionicConfig = jasmine.createSpy('set');
    chartDefaults = { animation: { duration: 1000 } };
    settings = signal({
      reduce_motion: reduceMotion,
    } as DeepReadonly<ISettings>);
    TestBed.configureTestingModule({
      providers: [
        { provide: SettingsStore, useValue: { settings } },
        {
          provide: MOTION_TARGETS,
          useValue: {
            systemQuery: systemPrefers === null ? null : query,
            root,
            ionicConfig: () => ({ set: ionicConfig }),
            chartDefaults,
          } satisfies MotionTargets,
        },
      ],
    });
    const reducedMotion = TestBed.inject(ReducedMotion);
    TestBed.tick();
    return reducedMotion;
  }

  function expectApplied(reduce: boolean): void {
    expect(root.getAttribute(REDUCE_MOTION_ATTRIBUTE)).toBe(String(reduce));
    expect(ionicConfig).toHaveBeenCalledWith('animated', !reduce);
    expect(chartDefaults.animation).toEqual(
      reduce ? false : { duration: 1000 },
    );
  }

  it('leaves the motion on by default', () => {
    expect(create(false, false).on()).toBeFalse();
    expectApplied(false);
  });

  it('turns Ionic and the own motion off when the system asks for less', () => {
    expect(create(true, false).on()).toBeTrue();
    expectApplied(true);
  });

  it('turns them off with the app setting alone', () => {
    expect(create(false, true).on()).toBeTrue();
    expectApplied(true);
  });

  it('follows the app setting when it changes', () => {
    const reducedMotion = create(false, false);

    settings.set({ reduce_motion: true } as DeepReadonly<ISettings>);
    TestBed.tick();
    expect(reducedMotion.on()).toBeTrue();
    expectApplied(true);

    settings.set({ reduce_motion: false } as DeepReadonly<ISettings>);
    TestBed.tick();
    expectApplied(false);
  });

  it('follows the system setting while the app is open', () => {
    const reducedMotion = create(false, false);

    systemChange({ matches: true } as MediaQueryListEvent);
    TestBed.tick();
    expect(reducedMotion.on()).toBeTrue();
    expectApplied(true);

    systemChange({ matches: false } as MediaQueryListEvent);
    TestBed.tick();
    expectApplied(false);
  });

  it('uses only the app setting where the system setting is unknown', () => {
    expect(create(null, true).on()).toBeTrue();
    expect(query.addEventListener).not.toHaveBeenCalled();
  });

  it('stops following the system setting when destroyed', () => {
    create(false, false);
    TestBed.resetTestingModule();

    expect(query.removeEventListener).toHaveBeenCalledWith(
      'change',
      systemChange,
    );
  });

  it('does not fail before Ionic has set up its config', () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SettingsStore,
          useValue: { settings: signal({} as DeepReadonly<ISettings>) },
        },
        {
          provide: MOTION_TARGETS,
          useValue: {
            systemQuery: null,
            root: document.createElement('html'),
            ionicConfig: () => undefined,
            chartDefaults: { animation: {} },
          } satisfies MotionTargets,
        },
      ],
    });
    const reducedMotion = TestBed.inject(ReducedMotion);

    expect(() => TestBed.tick()).not.toThrow();
    expect(reducedMotion.on()).toBeFalse();
  });
});

describe('MOTION_TARGETS', () => {
  it('reads the system setting, the document and Ionic from the browser', () => {
    const targets = TestBed.inject(MOTION_TARGETS);

    expect(targets.systemQuery?.matches).toBe(
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
    expect(targets.root).toBe(document.documentElement);
    const ionic = window as Window & { Ionic?: { config?: unknown } };
    expect(targets.ionicConfig()).toBe(
      ionic.Ionic?.config as ReturnType<MotionTargets['ionicConfig']>,
    );
    expect(targets.chartDefaults).toBe(Chart.defaults);
  });
});
