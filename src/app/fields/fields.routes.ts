import { Routes } from '@angular/router';

import {
  BEAN_FIELD_PAGES,
  BeanFieldSetting,
} from '../../stores/beans/bean-field-rows-rules';

/** Profile › Fields and its pages, in the stack of the tab it opens from. */
export const routes: Routes = [
  { path: '', loadComponent: () => import('./fields.page') },
  { path: 'template', loadComponent: () => import('./fields-template.page') },
  ...(Object.keys(BEAN_FIELD_PAGES) as BeanFieldSetting[]).map((setting) => ({
    path: BEAN_FIELD_PAGES[setting].path,
    loadComponent: () => import('./fields-beans.page'),
    data: { setting },
  })),
];

export default routes;
