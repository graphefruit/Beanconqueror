import { Routes } from '@angular/router';

/** The page of the views and the template at its tab "Card", in the stack of the brews. */
export const routes: Routes = [
  { path: '', loadComponent: () => import('./card-views.page') },
  {
    path: 'template',
    loadComponent: () => import('./fields-template.page'),
    data: { tab: 'card' },
  },
];

export default routes;
