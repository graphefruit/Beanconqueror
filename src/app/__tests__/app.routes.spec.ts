import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { UIHelper } from '../../services/uiHelper';
import { routes } from '../app.routes';

describe('the routes of the app', () => {
  let isReady: jasmine.Spy;
  let router: Router;

  beforeEach(() => {
    isReady = jasmine.createSpy('isBeanconqurorAppReady').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: UIHelper, useValue: { isBeanconqurorAppReady: isReady } },
      ],
    });
    router = TestBed.inject(Router);
  });

  it('open the dashboard once the app is ready', async () => {
    await router.navigateByUrl('/');

    expect(router.url).toBe('/home/dashboard');
    expect(isReady).toHaveBeenCalled();
  });

  it('wait for the app before any page', async () => {
    isReady.and.returnValue(new Promise<void>(() => undefined));
    let done = false;
    void router.navigateByUrl('/home/brews').then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve));

    expect(done).toBeFalse();
    expect(router.url).not.toBe('/home/brews');
  });

  it('send the former pages of the side menu to the profile tab', async () => {
    const moved: Record<string, string> = {
      '/statistic': '/home/profile/statistic',
      '/settings': '/home/profile',
      '/info/about': '/home/profile/info/about',
      '/brew-parameter': '/home/profile/fields',
      '/brew-parameter/manage': '/home/profile/fields',
      '/bean-parameter': '/home/profile/fields',
      '/bean-parameter/sort': '/home/profile/fields',
      '/graph-section': '/home/profile/graph',
      // Last: leaving the waters asks their page, which no outlet shows here.
      '/water-section/water': '/home/profile/water',
    };

    for (const [from, to] of Object.entries(moved)) {
      await router.navigateByUrl(from);
      expect(router.url).withContext(from).toBe(to);
    }
  });

  it('load the pages and routes outside the tabs', async () => {
    for (const one of routes) {
      for (const load of [one.loadComponent, one.loadChildren]) {
        if (load) {
          expect(await (load as () => unknown)())
            .withContext(one.path)
            .toBeTruthy();
        }
      }
    }
  });
});
