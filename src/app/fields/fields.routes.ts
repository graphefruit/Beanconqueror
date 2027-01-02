import { Routes } from '@angular/router';

import { BEAN_FIELD_PAGES } from '../../stores/beans/bean-field-rows-rules';

/** Profile › Fields and its pages, in the stack of the tab it opens from. */
export const routes: Routes = [
  { path: '', loadComponent: () => import('./fields.page') },
  { path: 'template', loadComponent: () => import('./fields-template.page') },
  {
    path: BEAN_FIELD_PAGES.bean_manage_parameters.path,
    loadComponent: () => import('./fields-bean.page'),
    data: { tab: 'form' },
  },
  {
    path: BEAN_FIELD_PAGES.bean_visible_list_view_parameters.path,
    loadComponent: () => import('./fields-bean.page'),
    data: { tab: 'card' },
  },
];

export default routes;
