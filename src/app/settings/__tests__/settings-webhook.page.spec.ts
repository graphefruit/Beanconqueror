import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';

import { NavController } from '@ionic/angular';

import { SectionHarness } from '../../../test-utils/settings-section-harness';
import { routes as homeRoutes } from '../../home/home.routes';
import { SettingsWebhookPageComponent } from '../settings-webhook.page';

describe('SettingsWebhookPageComponent', () => {
  it('hangs below the privacy group, before the group route', async () => {
    const paths = homeRoutes.map((route) => route.path);
    const index = paths.indexOf('profile/settings/datenschutz/webhook');

    expect(index).toBeGreaterThan(-1);
    expect(index).toBeLessThan(paths.indexOf('profile/settings/:group'));
    const loaded = await homeRoutes[index].loadComponent();
    expect(
      (loaded as { default: unknown }).default === SettingsWebhookPageComponent,
    ).toBeTrue();
  });

  it('names the page and leads back to the privacy group', async () => {
    const harness = new SectionHarness(SettingsWebhookPageComponent, [
      provideRouter([]),
      { provide: NavController, useValue: {} },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
      },
    ]);
    harness.configure();
    const page = await harness.render();

    const title = page.querySelector('[role="heading"]');
    expect(title.getAttribute('aria-level')).toBe('1');
    expect(title.textContent.trim()).toBe(
      harness.t('PAGE_SETTINGS_BREW_BY_WEIGHT_WEBHOOK_SECTION'),
    );
    expect(page.querySelector('ion-back-button').defaultHref).toBe(
      '/home/profile/settings/datenschutz',
    );
    expect(page.querySelector('app-settings-webhook')).not.toBeNull();
  });
});
