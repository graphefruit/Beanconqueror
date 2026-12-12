import { Routes } from '@angular/router';

import { BeanFieldSetting } from '../../stores/beans/bean-field-rows-rules';

const beans = () => import('./fields-beans.page');

/** Profile › Fields and its pages, in the stack of the tab it opens from. */
export const routes: Routes = [
  { path: '', loadComponent: () => import('./fields.page') },
  { path: 'template', loadComponent: () => import('./fields-template.page') },
  {
    path: 'beans/form',
    loadComponent: beans,
    data: { setting: 'bean_manage_parameters' satisfies BeanFieldSetting },
  },
  {
    path: 'beans/card',
    loadComponent: beans,
    data: {
      setting: 'bean_visible_list_view_parameters' satisfies BeanFieldSetting,
    },
  },
];

export default routes;
