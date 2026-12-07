import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';

import { isSettingsGroup } from '../../stores/profile-hub-rules';
import { DEVICE_ROUTES } from '../profile/devices/devices.routes';

const statistics = () => import('../statistic/statistic.page');
const brewParameters = () => import('../brew-parameter/brew-parameter.routes');
const beanParameters = () => import('../bean-parameter/bean-parameter.routes');

/** A group of the settings exists; any other path opens the hub. */
const knownGroup: CanActivateFn = (route) =>
  isSettingsGroup(route.paramMap.get('group')) ||
  inject(Router).parseUrl('/home/profile');

export const routes: Routes = [
  {
    path: 'dashboard',
    loadComponent: () => import('../dashboard/dashboard.page'),
  },
  {
    path: 'brews',
    loadComponent: () => import('../brew/brew.page'),
  },
  {
    path: 'beans',
    loadComponent: () => import('../beans/beans.page'),
  },
  {
    path: 'profile',
    loadComponent: () => import('../profile/profile.page'),
  },
  // A page lives in the stack of the tab it is opened from, so the tab bar
  // stays, that tab stays selected and back returns to where it was opened.
  {
    path: 'dashboard/statistic',
    loadComponent: statistics,
  },
  {
    path: 'brews/brew-parameter',
    loadChildren: brewParameters,
  },
  {
    path: 'beans/bean-parameter',
    loadChildren: beanParameters,
  },
  {
    path: 'profile/preparations',
    loadComponent: () => import('../preparation/preparation.page'),
    // Back while the archive shows goes back to the current methods first.
    canDeactivate: [
      (
        page: { mayLeave?: (to: string) => boolean },
        _route: unknown,
        _state: unknown,
        next: { url: string },
      ) => page.mayLeave?.(next.url) ?? true,
    ],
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
    canDeactivate: [
      (
        page: { mayLeave?: (to: string) => Promise<boolean> },
        _route: unknown,
        _state: unknown,
        next: { url: string },
      ) => page.mayLeave?.(next.url) ?? true,
    ],
  },
  {
    path: 'profile/mills/:uuid',
    loadComponent: () => import('../mill/mill-detail/mill-detail.page'),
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
  {
    path: 'profile/statistic',
    loadComponent: statistics,
  },
  {
    path: 'profile/brew-parameter',
    loadChildren: brewParameters,
  },
  {
    path: 'profile/bean-parameter',
    loadChildren: beanParameters,
  },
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
  },
  {
    path: 'profile/graph',
    loadComponent: () => import('../graph-section/graph/graph.page'),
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
