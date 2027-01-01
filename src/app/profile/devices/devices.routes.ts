import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';

import { SettingsStore } from '../../../stores/settings/settings.store';
import {
  DEVICE_PAGES,
  DevicePage,
  DEVICES_PATH,
  shownDevicePage,
} from './devices';

const page = () => import('./device-page.component');

/** An old address of the page of one scale leads to where it is now, with what was to be found there. */
const shownPage: CanActivateFn = (route) => {
  const page = route.data.page as DevicePage;
  const shown = shownDevicePage(page, inject(SettingsStore).settings());
  return (
    shown === page ||
    inject(Router).createUrlTree([DEVICES_PATH, shown], {
      queryParams: route.queryParams,
    })
  );
};

/**
 * The pages below the devices group, to be added below
 * DEVICES_PATH. The group itself shows `app-devices-overview`.
 */
export const DEVICE_ROUTES: Routes = DEVICE_PAGES.map((path) => ({
  path,
  loadComponent: page,
  canActivate: [shownPage],
  data: { page: path },
}));
