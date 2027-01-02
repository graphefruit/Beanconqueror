import { signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';

import { AlertController, NavController } from '@ionic/angular';

import { NEVER } from 'rxjs';

import { BluetoothTypes, ScaleType } from '../../../classes/devices';
import { AI_PROVIDER_ENUM } from '../../../enums/settings/aiProvider';
import { TEST_TYPE_ENUM } from '../../../enums/settings/refractometer';
import { WEBHOOK_AUTH_TYPE_ENUM } from '../../../enums/settings/webhookAuthType';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { Announcer } from '../../../services/a11y/announcer.service';
import { BrewReferencesService } from '../../../services/brewReferences/brew-references.service';
import { CurrencyService } from '../../../services/currencyService/currency.service';
import { HEALTH_PORT } from '../../../services/ports/health-port';
import { ShareService } from '../../../services/shareService/share-service.service';
import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import { ThemeService } from '../../../services/theme/theme.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBaristamodeBrewStorage } from '../../../services/uiBaristamodeBrewStorage';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIExcel } from '../../../services/uiExcel';
import { UIExportImportHelper } from '../../../services/uiExportImportHelper';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIGraphStorage } from '../../../services/uiGraphStorage.service';
import { UIGreenBeanStorage } from '../../../services/uiGreenBeanStorage';
import { UIHealthKit } from '../../../services/uiHealthKit';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UIRoastingMachineStorage } from '../../../services/uiRoastingMachineStorage';
import { UIToast } from '../../../services/uiToast';
import { UIUpdate } from '../../../services/uiUpdate';
import { UiVersionStorage } from '../../../services/uiVersionStorage';
import { UIWaterStorage } from '../../../services/uiWaterStorage';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import { FakeScale } from '../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../stores/devices/device-state';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { BackupCommands } from '../../../stores/settings/backup-commands';
import {
  SettingEntry,
  settingPath,
  SETTINGS_PATH,
  SETTINGS_REGISTRY,
  SettingsGroup,
} from '../../../stores/settings/settings-registry';
import { FakeHealthPort } from '../../../test-utils/fake-health-port';
import { SectionHarness } from '../../../test-utils/settings-section-harness';
import { LogComponent } from '../../info/log/log.component';
import { SettingsGroupComponent } from '../../settings/group/settings-group.component';
import { SettingsWebhookComponent } from '../../settings/sections/settings-webhook.component';
import { scaleSettingTarget } from '../devices/devices';
import { LiveGraphSettingsComponent } from '../devices/live-graph-settings.component';
import { PressureDeviceComponent } from '../devices/pressure-device.component';
import { RefractometerDeviceComponent } from '../devices/refractometer-device.component';
import { ScaleDeviceComponent } from '../devices/scale-device.component';
import { ScaleSetupComponent } from '../devices/scale-setup.component';
import { TemperatureDeviceComponent } from '../devices/temperature-device.component';

/**
 * Every setting of the registry has its control, under its id, on the page a
 * search hit opens (settingPath): nothing is lost in the groups and pages.
 */

/** Answers every call and property with itself, for services the controls do not use. */
function anything(): unknown {
  const stub: unknown = new Proxy(() => stub, {
    get: (_target, key) => (key === 'then' ? undefined : stub),
  });
  return stub;
}

const STORAGES = [
  UIPreparationStorage,
  UIBeanStorage,
  UIBrewStorage,
  UIBaristamodeBrewStorage,
  UIGraphStorage,
  UIMillStorage,
  UIRoastingMachineStorage,
  UIGreenBeanStorage,
  UIWaterStorage,
];

const UNUSED = [
  AlertController,
  NavController,
  UIAnalytics,
  UIUpdate,
  BrewReferencesService,
  UiVersionStorage,
  UIExcel,
  UIToast,
  UIFileHelper,
  UIExportImportHelper,
  VisualizerService,
  ThemeService,
  UIHelper,
  UIPreparationHelper,
  ShareService,
  Announcer,
];

const DEVICE_PAGES: Readonly<Record<string, Type<unknown>>> = {
  [`${SETTINGS_PATH}/geraete/waage`]: ScaleDeviceComponent,
  [`${SETTINGS_PATH}/geraete/drucksensor`]: PressureDeviceComponent,
  [`${SETTINGS_PATH}/geraete/thermometer`]: TemperatureDeviceComponent,
  [`${SETTINGS_PATH}/geraete/refraktometer`]: RefractometerDeviceComponent,
  [`${SETTINGS_PATH}/geraete/live-graph`]: LiveGraphSettingsComponent,
  '/home/profile/info/logs': LogComponent,
  [`${SETTINGS_PATH}/datenschutz/webhook`]: SettingsWebhookComponent,
};

/** Every switch that shows further rows is on. */
const ALL_ON: Partial<ISettings> = {
  bluetooth_scale_listening_threshold_active: true,
  bluetooth_scale_espresso_stop_on_no_weight_change: true,
  pressure_threshold_active: true,
  pressure_threshold_stop_shot_active: true,
  temperature_threshold_active: true,
  refractometer_test_type: TEST_TYPE_ENUM.AVERAGE,
  brew_milliseconds: true,
  brew_timer_start_delay_active: true,
  brew_save_automatic_active: true,
  show_graph_section: true,
  show_roasting_section: true,
  show_water_section: true,
  text_to_speech_active: true,
  text_to_speech_weight: true,
  text_to_speech_brew_time: true,
  haptic_feedback_active: true,
  visualizer_active: true,
  ai_provider: AI_PROVIDER_ENUM.CUSTOM,
  // Set differently, the two scale timer switches show on their own.
  bluetooth_scale_stop_timer_on_brew: true,
  bluetooth_scale_reset_timer_on_brew: false,
  // Keeping a device connected shows once one is set up.
  pressure_id: 'P1',
  temperature_id: 'T1',
  refractometer_id: 'R1',
  // A legacy Acaia connection mode shows the heartbeat slider.
  bluetooth_scale_acaia_connection_mode: 'V1',
};

/** The webhook shows the fields of one way to sign in at a time. */
const SCENARIOS: readonly Partial<ISettings>[] = [
  WEBHOOK_AUTH_TYPE_ENUM.BEARER,
  WEBHOOK_AUTH_TYPE_ENUM.BASIC,
  WEBHOOK_AUTH_TYPE_ENUM.HEADER,
].map((authType) => ({
  ...ALL_ON,
  brew_by_weight_webhook: {
    active: true,
    authType,
  } as ISettings['brew_by_weight_webhook'],
}));

/** With a scale set up, its values move to the page of that scale. */
const WITH_SCALE: Partial<ISettings> = {
  ...SCENARIOS[0],
  scale_id: 'S1',
  scale_type: ScaleType.LUNAR,
};

function pageOf(path: string): {
  component: Type<unknown>;
  inputs: Record<string, unknown>;
} {
  if (path.endsWith('/waage-1')) {
    return { component: ScaleSetupComponent, inputs: { index: 0 } };
  }
  const page = DEVICE_PAGES[path];
  if (page) {
    return { component: page, inputs: {} };
  }
  const group = path.slice(`${SETTINGS_PATH}/`.length) as SettingsGroup;
  return { component: SettingsGroupComponent, inputs: { group } };
}

async function idsOn(
  path: string,
  settings: Partial<ISettings>,
): Promise<Set<string>> {
  const { component, inputs } = pageOf(path);
  const harness = new SectionHarness(component, [
    provideRouter([]),
    {
      provide: ActivatedRoute,
      useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
    },
    ...STORAGES.map((token) => ({
      provide: token,
      useValue: {
        getAllEntries: () => [],
        getRawEntries: () => [],
        attachOnEvent: () => NEVER,
      },
    })),
    ...UNUSED.map((token) => ({ provide: token, useValue: anything() })),
    { provide: CurrencyService, useValue: { getCurrencies: () => ({}) } },
    UIHealthKit,
    { provide: HEALTH_PORT, useFactory: () => new FakeHealthPort() },
    { provide: TextToSpeechService, useValue: { available: true } },
    { provide: PreparationStore, useValue: { entries: signal([]) } },
    {
      provide: PreparationCommands,
      useValue: { recordField: () => Promise.resolve(true) },
    },
    {
      provide: BackupCommands,
      useValue: { lastAutomaticBackup: () => Promise.resolve(undefined) },
    },
    {
      provide: UILog,
      useValue: {
        getLogs: () => [],
        loadEarlier: () => Promise.resolve(),
        log: () => undefined,
        info: () => undefined,
        warn: () => undefined,
        error: () => undefined,
        debug: () => undefined,
      },
    },
  ]);
  harness.platforms = ['ios', 'capacitor'];
  harness.inputs = inputs;
  harness.configure();
  const scale = new FakeScale();
  harness.bluetooth.getScale.and.returnValue(scale);
  TestBed.inject(DeviceState).setScale(scale);
  harness.given({
    ...settings,
    brew_by_weight_webhook: {
      ...harness.initial.brew_by_weight_webhook,
      ...settings.brew_by_weight_webhook,
    },
  });
  const element = await harness.render();
  // Health and the folder rows show once their check has answered.
  await harness.settle();
  return new Set([...element.querySelectorAll('[id]')].map((each) => each.id));
}

function visibleIn(entry: SettingEntry, settings: Partial<ISettings>): boolean {
  return entry.visible?.(settings as ISettings) ?? true;
}

/** Only a scale with two weights has its curves, which the live graph page shows. */
function withTwoWeights(path: string): Partial<ISettings> {
  return path.endsWith('/live-graph')
    ? { scale_id: 'S1', scale_type: ScaleType.TIMEMORESCALE }
    : {};
}

describe('jump targets of the settings search', () => {
  const byPath = new Map<string, SettingEntry[]>();
  for (const entry of SETTINGS_REGISTRY) {
    const path = settingPath(entry);
    byPath.set(path, [...(byPath.get(path) ?? []), entry]);
  }

  it('shows every setting in one of the checked states', () => {
    expect(
      SETTINGS_REGISTRY.filter(
        (entry) =>
          ![...SCENARIOS, WITH_SCALE].some((scenario) =>
            visibleIn(entry, scenario),
          ),
      ).map((entry) => entry.id),
    ).toEqual([]);
  });

  // The values of the scale for everything open on the page of that scale.
  const onScalePage = SETTINGS_REGISTRY.filter(
    (entry) =>
      visibleIn(entry, WITH_SCALE) &&
      !SCENARIOS.some((scenario) => visibleIn(entry, scenario)) &&
      scaleSettingTarget(entry.id, WITH_SCALE as ISettings),
  );
  it('finds the values of the one scale on the page of the scale', async () => {
    const ids = await idsOn(`${SETTINGS_PATH}/geraete/waage`, {
      ...WITH_SCALE,
      known_bluetooth_devices: [
        {
          kind: BluetoothTypes.SCALE,
          type: ScaleType.LUNAR,
          id: 'S1',
          name: 'LUNAR',
          label: '',
          last_connected: 0,
          platform: '',
        },
      ],
    });
    expect(onScalePage.length).toBeGreaterThan(0);
    expect(
      onScalePage
        .map(
          (entry) =>
            scaleSettingTarget(entry.id, WITH_SCALE as ISettings)?.control,
        )
        .filter((control) => !ids.has(control)),
    ).toEqual([]);
  });

  // A link leads to a page, which has no control of it.
  const controls = [...byPath].map(
    ([path, entries]) =>
      [path, entries.filter(({ kind }) => kind !== 'link')] as const,
  );
  for (const [path, entries] of controls) {
    const checked = new Set<string>();
    SCENARIOS.forEach((scenario, index) => {
      const due = entries.filter(
        (entry) => !checked.has(entry.id) && visibleIn(entry, scenario),
      );
      due.forEach((entry) => checked.add(entry.id));
      if (due.length === 0) {
        return;
      }
      it(`finds the control of each setting on ${path} (state ${index + 1})`, async () => {
        const ids = await idsOn(path, {
          ...scenario,
          ...withTwoWeights(path),
        });
        expect(due.filter((entry) => !ids.has(entry.id)).map((e) => e.id))
          .withContext(path)
          .toEqual([]);
      });
    });
  }
});
