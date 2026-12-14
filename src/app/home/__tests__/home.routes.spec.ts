import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  convertToParamMap,
  NavigationExtras,
  provideRouter,
  Route,
  Router,
  UrlTree,
} from '@angular/router';

import { StatisticRangeStore } from '../../../stores/statistics/statistic-range.store';
import { routes } from '../home.routes';

function route(path: string): Route {
  const found = routes.find((one) => one.path === path);
  if (!found) {
    throw new Error(`no route ${path}`);
  }
  return found;
}

describe('the guard of the lists of preparations and grinders', () => {
  let extras: NavigationExtras & { animationDirection?: string };

  beforeEach(() => {
    extras = {};
    TestBed.configureTestingModule({
      providers: [
        {
          provide: Router,
          useValue: { currentNavigation: () => ({ extras }) },
        },
      ],
    });
  });

  function leave(path: string, mayLeave: jasmine.Spy): unknown {
    const route = routes.find((one) => one.path === path);
    const guard = route?.canDeactivate?.[0] as (...args: unknown[]) => unknown;
    return TestBed.runInInjectionContext(() =>
      guard({ mayLeave }, {}, {}, { url: '/home/profile' }),
    );
  }

  for (const path of ['profile/preparations', 'profile/mills']) {
    it(`tells ${path} where Back goes`, () => {
      const mayLeave = jasmine.createSpy('mayLeave').and.returnValue(false);

      expect(leave(path, mayLeave)).toBeFalse();
      expect(mayLeave).toHaveBeenCalledOnceWith('/home/profile');
    });

    it(`lets a tap on the tab leave ${path}, not Back`, () => {
      // Ionic sends a tap on a tab to the root of the tab with navigateRoot,
      // which passes the direction of its animation along.
      extras = { animationDirection: 'back' };
      const mayLeave = jasmine.createSpy('mayLeave').and.returnValue(true);

      expect(leave(path, mayLeave)).toBeTrue();
      expect(mayLeave).toHaveBeenCalledOnceWith(undefined);
    });
  }
});

describe('the guards of the settings and the statistics', () => {
  const enter = jasmine.createSpy('enter');

  beforeEach(() => {
    enter.calls.reset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: StatisticRangeStore, useValue: { enter } },
      ],
    });
  });

  function activate(
    path: string,
    index: number,
    params: Record<string, string>,
    url = '/home/profile/statistic/x',
  ): unknown {
    const guard = route(path).canActivate?.[index] as (
      ...args: unknown[]
    ) => unknown;
    const snapshot = {
      paramMap: convertToParamMap(params),
    } as ActivatedRouteSnapshot;
    return TestBed.runInInjectionContext(() => guard(snapshot, { url }));
  }

  function serialized(result: unknown): string {
    return TestBed.inject(Router).serializeUrl(result as UrlTree);
  }

  it('opens a known group of the settings and the hub for any other', () => {
    expect(
      activate('profile/settings/:group', 0, { group: 'allgemein' }),
    ).toBeTrue();
    expect(
      serialized(activate('profile/settings/:group', 0, { group: 'nope' })),
    ).toBe('/home/profile');
  });

  it('opens a known page of the statistics and the overview of its tab for any other', () => {
    const path = 'dashboard/statistic/:page';

    expect(activate(path, 0, { page: 'beans' })).toBeTrue();
    expect(
      serialized(
        activate(path, 0, { page: 'nope' }, '/home/dashboard/statistic/nope'),
      ),
    ).toBe('/home/dashboard/statistic');
  });

  it('tells the period of the statistics where they are entered from', () => {
    TestBed.runInInjectionContext(() =>
      (route('profile/statistic').canActivate?.[0] as () => unknown)(),
    );

    expect(enter).toHaveBeenCalledOnceWith(TestBed.inject(Router).url);
  });
});

describe('the routes of the tabs', () => {
  it('lead each former parameter page to Profile › Fields', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'home', children: routes }])],
    });
    const router = TestBed.inject(Router);

    for (const from of [
      '/home/brews/brew-parameter',
      '/home/beans/bean-parameter/roast',
      '/home/profile/brew-parameter/manage',
      '/home/profile/bean-parameter',
    ]) {
      await router.navigateByUrl(from);
      expect(router.url).withContext(from).toBe('/home/profile/fields');
    }
  });

  it('load a page or the routes behind each lazy route', async () => {
    const lazy = routes.filter((one) => one.loadComponent || one.loadChildren);

    for (const one of lazy) {
      const load = (one.loadComponent ?? one.loadChildren) as () => unknown;
      expect(await load())
        .withContext(one.path)
        .toBeTruthy();
    }
    expect(lazy.length).toBeGreaterThan(20);
  });
});
