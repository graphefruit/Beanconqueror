import { Routes } from '@angular/router';

import { baristaPage } from '../brew/brew-screens';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'barista',
    pathMatch: 'full',
  },
  {
    path: 'barista',
    loadComponent: baristaPage,
  },
  {
    path: 'brews',
    loadComponent: () => import('./baristamode-brews/baristamode-brews.page'),
  },
  {
    path: 'statistics',
    loadComponent: () =>
      import('./baristamode-statistics/baristamode-statistics.page'),
  },
];

export default routes;
