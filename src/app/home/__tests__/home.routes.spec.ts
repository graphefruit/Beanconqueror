import { TestBed } from '@angular/core/testing';
import { NavigationExtras, Router } from '@angular/router';

import { routes } from '../home.routes';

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
