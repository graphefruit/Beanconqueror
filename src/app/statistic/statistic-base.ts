import { ActivatedRouteSnapshot } from '@angular/router';

/**
 * The way to the overview of the statistics in the stack of a tab, e.g.
 * "/home/profile/statistic" for "/home/profile/statistic/beans?x=1".
 */
export function statisticBase(url: string): string {
  const path = url.split(/[?#]/)[0];
  const at = path.indexOf('/statistic');
  return at < 0
    ? '/home/profile/statistic'
    : path.slice(0, at + '/statistic'.length);
}

/** Where Back leads from the overview, by the tab it was opened from. */
export function statisticOrigin(base: string): {
  readonly name: string;
  readonly link: string;
} {
  return base.startsWith('/home/dashboard')
    ? { name: 'NAV_HOME', link: '/home/dashboard' }
    : { name: 'NAV_PROFILE', link: '/home/profile' };
}

/** The path of a route, e.g. "/home/profile/statistic/beans". */
export function routePath(route: ActivatedRouteSnapshot): string {
  return `/${route.pathFromRoot
    .flatMap((part) => part.url.map((segment) => segment.path))
    .join('/')}`;
}
