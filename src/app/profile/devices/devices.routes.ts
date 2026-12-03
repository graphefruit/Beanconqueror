import { Routes } from '@angular/router';

import { DevicePage } from './devices';

const page = () => import('./device-page.component');

/**
 * The pages below the devices group, to be added as children of
 * DEVICES_PATH. The group itself shows `app-devices-overview`.
 */
export const DEVICE_ROUTES: Routes = (
  [
    'waage',
    'drucksensor',
    'thermometer',
    'refraktometer',
    'bekannte-geraete',
    'live-graph',
  ] satisfies DevicePage[]
).map((path) => ({ path, loadComponent: page, data: { page: path } }));
