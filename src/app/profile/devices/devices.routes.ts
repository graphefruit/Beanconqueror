import { Routes } from '@angular/router';

import { DEVICE_PAGES } from './devices';

const page = () => import('./device-page.component');

/**
 * The pages below the devices group, to be added below
 * DEVICES_PATH. The group itself shows `app-devices-overview`.
 */
export const DEVICE_ROUTES: Routes = DEVICE_PAGES.map((path) => ({
  path,
  loadComponent: page,
  data: { page: path },
}));
