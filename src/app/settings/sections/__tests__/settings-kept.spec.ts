import { Type } from '@angular/core';
import { provideRouter } from '@angular/router';

import { NavController } from '@ionic/angular';

import { BREW_DISPLAY_IMAGE_TYPE } from '../../../../enums/brews/brewDisplayImageType';
import { TEST_TYPE_ENUM } from '../../../../enums/settings/refractometer';
import { WEBHOOK_AUTH_TYPE_ENUM } from '../../../../enums/settings/webhookAuthType';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { HEALTH_PORT } from '../../../../services/ports/health-port';
import { ThemeService } from '../../../../services/theme/theme.service';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIHealthKit } from '../../../../services/uiHealthKit';
import { UIHelper } from '../../../../services/uiHelper';
import { UIToast } from '../../../../services/uiToast';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { FakeHealthPort } from '../../../../test-utils/fake-health-port';
import { SectionHarness } from '../../../../test-utils/settings-section-harness';
import { RefractometerDeviceComponent } from '../../../profile/devices/refractometer-device.component';
import { ScaleDeviceComponent } from '../../../profile/devices/scale-device.component';
import { SettingsGeneralComponent } from '../settings-general.component';
import { SettingsHapticComponent } from '../settings-haptic.component';
import { SettingsScaleGraphsComponent } from '../settings-scale-graphs.component';
import { SettingsWebhookComponent } from '../settings-webhook.component';

/** Each setting is changed on its page, stored, and shown as changed when the page opens again. */

interface Kept {
  readonly id: string;
  readonly page: Type<unknown>;
  readonly inputs?: Readonly<Record<string, unknown>>;
  /** What has to be set for the setting to show. */
  readonly given?: Partial<ISettings>;
  readonly to: unknown;
  readonly stored: (settings: ISettings) => unknown;
}

const BREWING = {
  page: SettingsGeneralComponent,
  inputs: { group: 'bruehen' },
};
const signIn = (authType: WEBHOOK_AUTH_TYPE_ENUM) => ({
  page: SettingsWebhookComponent,
  given: {
    brew_by_weight_webhook: {
      active: true,
      authType,
    } as ISettings['brew_by_weight_webhook'],
  },
});
const CURVES = { page: SettingsScaleGraphsComponent };

const KEPT: readonly Kept[] = [
  {
    ...BREWING,
    id: 'brew.imageType',
    to: BREW_DISPLAY_IMAGE_TYPE.BEAN,
    stored: (settings) => settings.brew_display_image_type,
  },
  {
    ...BREWING,
    id: 'brew.numericGrindKeyboard',
    to: true,
    stored: (settings) => settings.use_numeric_keyboard_for_grind_size,
  },
  {
    page: SettingsHapticComponent,
    given: { haptic_feedback_active: true },
    id: 'haptic.tare',
    to: true,
    stored: (settings) => settings.haptic_feedback_tare,
  },
  {
    ...signIn(WEBHOOK_AUTH_TYPE_ENUM.BEARER),
    id: 'webhook.bearerToken',
    to: 'token-1',
    stored: (settings) => settings.brew_by_weight_webhook.bearerToken,
  },
  {
    ...signIn(WEBHOOK_AUTH_TYPE_ENUM.BASIC),
    id: 'webhook.basicUsername',
    to: 'barista',
    stored: (settings) => settings.brew_by_weight_webhook.basicUsername,
  },
  {
    ...signIn(WEBHOOK_AUTH_TYPE_ENUM.BASIC),
    id: 'webhook.basicPassword',
    to: 'secret',
    stored: (settings) => settings.brew_by_weight_webhook.basicPassword,
  },
  {
    ...signIn(WEBHOOK_AUTH_TYPE_ENUM.HEADER),
    id: 'webhook.customHeaderName',
    to: 'X-Relay',
    stored: (settings) => settings.brew_by_weight_webhook.customHeaderName,
  },
  {
    ...signIn(WEBHOOK_AUTH_TYPE_ENUM.HEADER),
    id: 'webhook.customHeaderValue',
    to: 'on',
    stored: (settings) => settings.brew_by_weight_webhook.customHeaderValue,
  },
  {
    page: ScaleDeviceComponent,
    id: 'scale.espressoOneCup',
    to: true,
    stored: (settings) => settings.bluetooth_scale_espresso_just_one_cup,
  },
  {
    page: RefractometerDeviceComponent,
    given: { refractometer_test_type: TEST_TYPE_ENUM.AVERAGE },
    id: 'refractometer.testNumber',
    to: 7,
    stored: (settings) => settings.refractometer_test_number,
  },
  {
    ...CURVES,
    id: 'graph.filterRealtimeFlow',
    to: true,
    stored: (settings) => settings.graph.FILTER.realtime_flow,
  },
  {
    ...CURVES,
    id: 'graph.espressoWeight',
    to: false,
    stored: (settings) => settings.graph.ESPRESSO.weight,
  },
  {
    ...CURVES,
    id: 'graph.espressoRealtimeFlow',
    to: false,
    stored: (settings) => settings.graph.ESPRESSO.realtime_flow,
  },
  {
    ...CURVES,
    id: 'graph.filterFlowAxis',
    to: { lower: 1, upper: 12 },
    stored: (settings) => settings.graph_flow.FILTER,
  },
  {
    ...CURVES,
    id: 'graph.espressoFlowAxis',
    to: { lower: 1, upper: 6 },
    stored: (settings) => settings.graph_flow.ESPRESSO,
  },
  {
    ...CURVES,
    id: 'graph.filterTimeAxis',
    to: 35,
    stored: (settings) => settings.graph_time.FILTER.NORMAL_SCREEN,
  },
  {
    ...CURVES,
    id: 'graph.filterTimeAxisFullScreen',
    to: 55,
    stored: (settings) => settings.graph_time.FILTER.FULL_SCREEN,
  },
];

describe('a setting that is changed', () => {
  for (const kept of KEPT) {
    it(`${kept.id} is stored and shown when its page opens again`, async () => {
      const harness = new SectionHarness(kept.page, [
        provideRouter([]),
        UIHealthKit,
        { provide: HEALTH_PORT, useFactory: () => new FakeHealthPort() },
        ...[
          NavController,
          ThemeService,
          UIAnalytics,
          UIHelper,
          UIToast,
          UIBrewStorage,
        ].map((token) => ({ provide: token, useValue: {} })),
        { provide: PreparationStore, useValue: { entries: () => [] } },
      ]);
      harness.configure();
      harness.inputs = kept.inputs ?? {};
      const given = { ...kept.given };
      if (given.brew_by_weight_webhook) {
        given.brew_by_weight_webhook = {
          ...harness.initial.brew_by_weight_webhook,
          ...given.brew_by_weight_webhook,
        };
      }
      harness.given(given);
      await harness.render();
      expect(kept.stored(harness.stored())).not.toEqual(kept.to);

      const control = () => {
        const found = harness.element.querySelector<
          HTMLElement & { value: unknown; checked: boolean }
        >(`[id="${kept.id}"]`);
        if (!found) {
          throw new Error(`There is no ${kept.id}`);
        }
        return found;
      };
      if (control().matches('ion-toggle, ion-checkbox')) {
        await harness.tap(control());
      } else if (control().matches('ion-range')) {
        control().dispatchEvent(
          new CustomEvent('ionChange', { detail: { value: kept.to } }),
        );
      } else if (control().matches('ion-input')) {
        control().value = kept.to;
        control().dispatchEvent(
          new CustomEvent('ionInput', { detail: { value: kept.to } }),
        );
        control().dispatchEvent(new CustomEvent('ionBlur'));
      } else {
        const name = control().querySelector('.label').textContent.trim();
        await harness.choose(name, kept.to);
      }
      await harness.settle();
      expect(kept.stored(harness.stored())).toEqual(kept.to);

      harness.fixture.destroy();
      await harness.render();

      const shown = control();
      if (shown.matches('ion-toggle, ion-checkbox')) {
        expect(shown.checked).toBe(kept.to as boolean);
      } else if (shown.matches('ion-range, ion-input')) {
        expect(shown.value).toEqual(kept.to);
      } else {
        expect(shown.querySelector('.value').textContent.trim()).toBe(
          harness.t('PAGE_SETTINGS_BREW_DISPLAY_IMAGE_TYPE_BEAN'),
        );
      }
    });
  }
});
