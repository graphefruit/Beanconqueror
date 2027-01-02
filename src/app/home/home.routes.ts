import { inject } from '@angular/core';
import {
  CanActivateFn,
  CanDeactivateFn,
  Router,
  Routes,
} from '@angular/router';

import { isSettingsGroup } from '../../stores/profile-hub-rules';
import { isStatisticPage } from '../../stores/statistics/statistic-card-rules';
import { StatisticRangeStore } from '../../stores/statistics/statistic-range.store';
import { DEVICE_ROUTES } from '../profile/devices/devices.routes';
import { statisticBase } from '../statistic/statistic-base';

const statistics = () => import('../statistic/statistic.page');
const statisticPage = () =>
  import('../statistic/section/statistic-section.page');
const statisticCustomize = () =>
  import('../statistic/customize/statistic-customize.page');
const fields = () => import('../fields/fields.routes');
const cardViews = () => import('../fields/card-views.routes');

/** The former parameter pages and list gears lead to Profile › Fields. */
const formerFields: Routes = [
  'brews/brew-parameter',
  'beans/bean-parameter',
  'brews/fields',
  'beans/fields',
  'profile/brew-parameter',
  'profile/bean-parameter',
].flatMap((path) =>
  [path, `${path}/:page`].map((from) => ({
    path: from,
    redirectTo: '/home/profile/fields',
    pathMatch: 'full' as const,
  })),
);

/**
 * The guard of a list whose Back leaves its archive first: the page hears
 * where Back goes (`back`), and nothing on a tap on a tab, which leaves at
 * once. Ionic sends a tap on a tab to its root with navigateRoot, which
 * passes the direction of its animation along; Back pops without one. A
 * route left before its page was made has none to ask.
 */
const backLeavesArchiveFirst: CanDeactivateFn<
  {
    mayLeave?: (back?: string) => boolean | Promise<boolean>;
  } | null
> = (page, _route, _state, next) => {
  const extras = inject(Router).currentNavigation()?.extras as
    { animationDirection?: unknown } | undefined;
  const tab = extras?.animationDirection !== undefined;
  return page?.mayLeave?.(tab ? undefined : next.url) ?? true;
};

/** A group of the settings exists; any other path opens the hub. */
const knownGroup: CanActivateFn = (route) =>
  isSettingsGroup(route.paramMap.get('group')) ||
  inject(Router).parseUrl('/home/profile');

/**
 * The period of the statistics starts with all time when they are entered
 * from outside (the profile, Home); between their pages it stays.
 */
const enterStatistics: CanActivateFn = () => {
  inject(StatisticRangeStore).enter(inject(Router).url);
  return true;
};

/** One of the five pages of the statistics; any other leads to the overview. */
const knownStatisticPage: CanActivateFn = (route, state) =>
  isStatisticPage(route.paramMap.get('page')) ||
  inject(Router).parseUrl(statisticBase(state.url));

/** The overview, its pages and their settings in the stack of a tab. */
function statisticRoutes(tab: string): Routes {
  return [
    {
      path: `${tab}/statistic`,
      loadComponent: statistics,
      canActivate: [enterStatistics],
    },
    {
      path: `${tab}/statistic/:page`,
      loadComponent: statisticPage,
      canActivate: [knownStatisticPage, enterStatistics],
    },
    {
      path: `${tab}/statistic/:page/customize`,
      loadComponent: statisticCustomize,
      canActivate: [knownStatisticPage, enterStatistics],
    },
  ];
}

export const routes: Routes = [
  {
    path: 'dashboard',
    loadComponent: () => import('../dashboard/dashboard.page'),
  },
  // "Customize Home": the blocks of Home as the cards of a statistic page.
  {
    path: 'dashboard/customize',
    loadComponent: statisticCustomize,
    data: { page: 'home' },
  },
  {
    path: 'brews',
    loadComponent: () => import('../brew/brew.page'),
  },
  // The views of the brew card, opened from the list of the brews.
  {
    path: 'brews/card-views',
    loadChildren: cardViews,
  },
  {
    path: 'beans',
    loadComponent: () => import('../beans/beans.page'),
    // A form beside the list on a wide tablet asks before its input is lost.
    canDeactivate: [backLeavesArchiveFirst],
  },
  // The views of the bean card, opened from the list of the beans.
  {
    path: 'beans/card',
    loadComponent: () => import('../fields/fields-bean.page'),
    data: { tab: 'card', back: '/home/beans' },
  },
  {
    path: 'profile',
    loadComponent: () => import('../profile/profile.page'),
  },
  // A page lives in the stack of the tab it is opened from, so the tab bar
  // stays, that tab stays selected and back returns to where it was opened.
  ...statisticRoutes('dashboard'),
  {
    path: 'profile/preparations',
    loadComponent: () => import('../preparation/preparation.page'),
    // Back while the archive shows goes back to the current methods first.
    canDeactivate: [backLeavesArchiveFirst],
  },
  {
    path: 'profile/preparations/:uuid',
    loadComponent: () =>
      import('../preparation/preparation-detail-page/preparation-detail.page'),
  },
  {
    path: 'profile/preparations/:uuid/machine',
    loadComponent: () => import('../preparation/machine/machine.page'),
  },
  {
    path: 'profile/preparations/:uuid/machine/schedule',
    loadComponent: () =>
      import('../preparation/machine/sanremo/sanremo-schedule.page'),
  },
  {
    path: 'profile/mills',
    loadComponent: () => import('../mill/mill.page'),
    // A form beside the list on a wide tablet asks before its input is lost;
    // Back while the archive shows goes back to the current grinders first.
    canDeactivate: [backLeavesArchiveFirst],
  },
  {
    path: 'profile/mills/:uuid',
    loadComponent: () => import('../mill/mill-detail/mill-detail.page'),
  },
  {
    path: 'profile/mills/:uuid/connect',
    loadComponent: () =>
      import('../mill/mill-connection/grinder-wizard.component'),
  },
  {
    path: 'profile/mills/:uuid/connection',
    loadComponent: () => import('../mill/mill-connection/grinder.page'),
  },
  {
    path: 'profile/green-beans',
    loadComponent: () => import('../green-beans/green-beans.page'),
    // A form beside the list on a wide tablet asks before its input is lost.
    canDeactivate: [backLeavesArchiveFirst],
  },
  {
    path: 'profile/green-beans/:uuid',
    loadComponent: () => import('../green-beans/green-bean-detail.page'),
  },
  {
    path: 'profile/green-beans/:uuid/roasts',
    loadComponent: () =>
      import('../../components/roast-history/roast-history.page'),
    data: { at: 'green', list: '/home/profile/green-beans' },
  },
  {
    path: 'profile/roasting-machines',
    loadComponent: () =>
      import('../roasting-section/roasting-machine/roasting-machine.page'),
    // As the grinders: a form beside the list asks first, Back leaves the
    // archive first.
    canDeactivate: [backLeavesArchiveFirst],
  },
  {
    path: 'profile/roasting-machines/:uuid',
    loadComponent: () =>
      import('../roasting-section/roasting-machine/roasting-machine-detail/roasting-machine-detail.page'),
  },
  {
    path: 'profile/roasting-machines/:uuid/roasts',
    loadComponent: () =>
      import('../../components/roast-history/roast-history.page'),
    data: { at: 'machine', list: '/home/profile/roasting-machines' },
  },
  // The profiles of a Sanremo YOU; the machine page of the method leads here.
  {
    path: 'profile/preparations/:uuid/sanremo/profiles',
    loadComponent: () => import('../sanremo/sanremo-profiles.page'),
  },
  {
    path: 'profile/preparations/:uuid/sanremo/profiles/library/:group',
    loadComponent: () => import('../sanremo/sanremo-library.page'),
  },
  {
    path: 'profile/preparations/:uuid/sanremo/profiles/:profile',
    loadComponent: () => import('../sanremo/sanremo-profile.page'),
  },
  // The section switches are part of the group General.
  {
    path: 'profile/sections',
    redirectTo: 'profile/settings/allgemein',
    pathMatch: 'full',
  },
  ...statisticRoutes('profile'),
  {
    path: 'profile/fields',
    loadChildren: fields,
  },
  ...formerFields,
  // The settings are groups in the hub itself.
  {
    path: 'profile/settings',
    redirectTo: 'profile',
    pathMatch: 'full',
  },
  // The pages of the devices group; the group itself is the route below.
  ...DEVICE_ROUTES.map((route) => ({
    ...route,
    path: `profile/settings/geraete/${route.path}`,
  })),
  {
    path: 'profile/settings/datenschutz/webhook',
    loadComponent: () => import('../settings/settings-webhook.page'),
  },
  {
    path: 'profile/settings/:group',
    canActivate: [knownGroup],
    loadComponent: () => import('../settings/settings-group.page'),
  },
  {
    path: 'profile/info',
    loadChildren: () => import('../info/info.routes'),
  },
  {
    path: 'profile/water',
    loadComponent: () => import('../water-section/water/water.page'),
    // A form beside the list on a wide tablet asks before its input is lost;
    // Back while the archive shows goes back to the current waters first.
    canDeactivate: [backLeavesArchiveFirst],
  },
  {
    path: 'profile/water/:uuid',
    loadComponent: () =>
      import('../water-section/water/water-detail/water-detail.page'),
  },
  {
    path: 'profile/vessels',
    loadComponent: () => import('../vessel/vessel.page'),
    // As the waters: a form beside the list asks first, Back leaves the
    // archive first.
    canDeactivate: [backLeavesArchiveFirst],
  },
  {
    path: 'profile/vessels/order',
    loadComponent: () => import('../vessel/vessel-order/vessel-order.page'),
  },
  {
    path: 'profile/vessels/:uuid',
    loadComponent: () => import('../vessel/vessel-detail/vessel-detail.page'),
  },
  {
    path: 'profile/graph',
    loadComponent: () => import('../graph-section/graph/graph.page'),
    // As the other lists: Back while the archive shows goes back to the
    // current reference curves first.
    canDeactivate: [backLeavesArchiveFirst],
  },
  // Former tab routes, kept for existing links.
  {
    path: 'preparations',
    redirectTo: 'profile/preparations',
    pathMatch: 'full',
  },
  {
    path: 'mills',
    redirectTo: 'profile/mills',
    pathMatch: 'full',
  },
];

export default routes;
