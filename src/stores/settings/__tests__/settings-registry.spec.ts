import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import fr from '../../../assets/i18n/fr.json';
import { Settings } from '../../../classes/settings/settings';
import { ISettings } from '../../../interfaces/settings/iSettings';
import {
  GROUP_LABEL_KEYS,
  settingEntry,
  settingPath,
  SETTINGS_REGISTRY,
} from '../settings-registry';
import { translated, Translations } from '../settings-search';

/**
 * Every stored value that can be set in the app today, from the settings
 * inventory of the redesign (the device pairing row split per device).
 */
const INVENTORY = [
  'user.nickname',
  'language',
  'date_format',
  'startup_view',
  'show_roasting_section',
  'show_water_section',
  'show_graph_section',
  'theme_mode',
  'reduce_motion',
  'text_to_speech_active',
  'text_to_speech_weight',
  'text_to_speech_interval_rate',
  'text_to_speech_whole_grams',
  'text_to_speech_brew_time',
  'text_to_speech_brew_time_interval',
  'text_to_speech_brew_start_end',
  'text_to_speech_pitch',
  'text_to_speech_rate',
  'haptic_feedback_active',
  'haptic_feedback_brew_started',
  'haptic_feedback_brew_stopped',
  'haptic_feedback_tare',
  'brew_rating',
  'brew_rating_steps',
  'best_brew',
  'brew_milliseconds',
  'brew_milliseconds_leading_digits',
  'brew_timer_start_delay_active',
  'brew_timer_start_delay_time',
  'brew_save_automatic_active',
  'brew_save_automatic_active_delay',
  'wake_lock',
  'fast_brew_repeat',
  'brew_display_image_type',
  'use_numeric_keyboard_for_grind_size',
  'brew_timer_show_hours',
  'brew_timer_show_minutes',
  'brew_by_weight_webhook.defaultTargetWeight',
  'bean_rating',
  'bean_rating_steps',
  'currency',
  'freeze_coffee_beans',
  'show_archived_beans',
  'show_archived_green_beans',
  'show_archived_brews',
  'show_archived_graphs',
  'show_archived_preparations',
  'show_archived_mills',
  'show_archived_waters',
  'show_archived_roasting_machines',
  'show_archived_brews_on_dashboard',
  'statistics.bean_date_field',
  'statistics.show_archived_preparations',
  'statistics.show_archived_mills',
  'image_quality',
  'show_backup_issues',
  'matomo_analytics',
  'track_brew_coordinates',
  'track_caffeine_consumption',
  'visualizer_active',
  'visualizer_server',
  'visualizer_url',
  'visualizer_username',
  'visualizer_password',
  'visualizer_upload_automatic',
  'brew_by_weight_webhook.active',
  'brew_by_weight_webhook.predictiveMode',
  'brew_by_weight_webhook.url',
  'brew_by_weight_webhook.authType',
  'brew_by_weight_webhook.bearerToken',
  'brew_by_weight_webhook.basicUsername',
  'brew_by_weight_webhook.basicPassword',
  'brew_by_weight_webhook.customHeaderName',
  'brew_by_weight_webhook.customHeaderValue',
  'ai_provider',
  'cloud_ai_api_key',
  'cloud_ai_model',
  'cloud_ai_prompt_appendix',
  'cloud_ai_base_url',
  'scale_id',
  'pressure_id',
  'temperature_id',
  'refractometer_id',
  'known_bluetooth_devices',
  'bluetooth_devices_show_connection_messages',
  'bluetooth_scale_stay_connected',
  'bluetooth_scale_tare_on_brew',
  'bluetooth_scale_stop_timer_on_brew',
  'bluetooth_scale_reset_timer_on_brew',
  'bluetooth_scale_tare_on_start_timer',
  'bluetooth_scale_maximize_on_start_timer',
  'maximize_hide_value_cards_on_maximize_screen',
  'bluetooth_scale_listening_threshold_active',
  'bluetooth_scale_listening_threshold_start',
  'bluetooth_scale_espresso_stop_on_no_weight_change',
  'bluetooth_scale_espresso_stop_on_no_weight_change_min_flow',
  'bluetooth_ignore_negative_values',
  'bluetooth_ignore_anomaly_values',
  'bluetooth_scale_ignore_weight_button_active',
  'bluetooth_scale_first_drip_threshold',
  'bluetooth_scale_espresso_just_one_cup',
  'bluetooth_command_delay',
  'bluetooth_scale_acaia_connection_mode',
  'acaia_heartbeat_command_delay',
  'pressure_stay_connected',
  'pressure_threshold_active',
  'pressure_threshold_bar',
  'pressure_threshold_stop_shot_active',
  'pressure_threshold_stop_shot_bar',
  'temperature_stay_connected',
  'temperature_threshold_active',
  'temperature_threshold_temp',
  'refractometer_stay_connected',
  'refractometer_auto_test',
  'refractometer_test_type',
  'refractometer_test_number',
  'graph.FILTER.weight',
  'graph.FILTER.calc_flow',
  'graph.FILTER.realtime_flow',
  'graph.FILTER.weightSecond',
  'graph.FILTER.realtime_flowSecond',
  'graph.ESPRESSO.weight',
  'graph.ESPRESSO.calc_flow',
  'graph.ESPRESSO.realtime_flow',
  'graph_weight.FILTER',
  'graph_weight.ESPRESSO',
  'graph_flow.FILTER',
  'graph_flow.ESPRESSO',
  'graph_time.FILTER.NORMAL_SCREEN',
  'graph_time.FILTER.FULL_SCREEN',
  'graph_time.ESPRESSO.NORMAL_SCREEN',
  'graph_time.ESPRESSO.FULL_SCREEN',
  'graph_pressure',
  'graph_colors.weight',
  'graph_colors.flowPerSecond',
  'graph_colors.realtimeFlow',
  'graph_colors.pressure',
  'graph_colors.temperature',
  'graph_colors.waterDispensed',
  'graph_colors.waterDispensedFlowSecond',
  'bluetooth_log',
  'manage_parameters',
  'default_last_coffee_parameters',
  'repeat_coffee_parameters',
  'brew_order',
  'visible_list_view_parameters',
  'bean_manage_parameters',
  'bean_visible_list_view_parameters',
  'manage_parameters.set_last_coffee_brew',
  'manage_parameters.set_custom_brew_time',
  'repeat_coffee_parameters.repeat_coffee_active',
];

const PARAMETER_PAGES =
  'set on the parameter pages, which the hub links as pages';

/** Inventory values the registry leaves out on purpose. */
const EXEMPT: Record<string, string> = {
  bluetooth_ignore_negative_values:
    'its control was fixed off and is gone; the value stays stored',
  bluetooth_ignore_anomaly_values:
    'its control was fixed off and is gone; the value stays stored',
  brew_timer_show_hours: 'set in the time popover of the brew form',
  brew_timer_show_minutes: 'set in the time popover of the brew form',
  known_bluetooth_devices: 'listed inside the pairing entry of each device',
  manage_parameters: PARAMETER_PAGES,
  default_last_coffee_parameters: PARAMETER_PAGES,
  repeat_coffee_parameters: PARAMETER_PAGES,
  brew_order: PARAMETER_PAGES,
  visible_list_view_parameters: PARAMETER_PAGES,
  bean_manage_parameters: PARAMETER_PAGES,
  bean_visible_list_view_parameters: PARAMETER_PAGES,
  'manage_parameters.set_last_coffee_brew': PARAMETER_PAGES,
  'manage_parameters.set_custom_brew_time': PARAMETER_PAGES,
  'repeat_coffee_parameters.repeat_coffee_active': PARAMETER_PAGES,
};

function settings(fields: Partial<ISettings> = {}): ISettings {
  return JSON.parse(
    JSON.stringify(Object.assign(new Settings(), fields)),
  ) as ISettings;
}

describe('settings registry', () => {
  it('shows no hint on the espresso stop that leaves out its conditions in a language not translated yet', () => {
    const hint = settingEntry('scale.espressoStop')?.descKey;

    expect(translated(en, hint)).toContain('5 seconds and 1\u00a0:\u00a01');
    expect(translated(fr, hint) ?? '').toMatch(/^$|5/);
  });

  const dictionaries: Record<string, Translations> = { en, de };

  it('gives every entry its own id', () => {
    const ids = SETTINGS_REGISTRY.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const [lang, dict] of Object.entries(dictionaries)) {
    it(`finds every text key in ${lang}`, () => {
      const missing = SETTINGS_REGISTRY.flatMap((entry) =>
        [entry.labelKey, entry.descKey, entry.searchKey].filter(
          (key) => key !== undefined && translated(dict, key) === undefined,
        ),
      );
      const groups = Object.values(GROUP_LABEL_KEYS).filter(
        (key) => translated(dict, key) === undefined,
      );
      expect([...missing, ...groups]).toEqual([]);
    });
  }

  it('covers every value of the inventory that has a control', () => {
    const covered = new Set(
      SETTINGS_REGISTRY.flatMap((entry) => [entry.field, entry.alsoField]),
    );
    const missing = INVENTORY.filter(
      (field) => !covered.has(field as never) && EXEMPT[field] === undefined,
    );
    expect(missing).toEqual([]);
  });

  it('exempts only values the registry does not cover', () => {
    const covered = new Set<string>(
      SETTINGS_REGISTRY.flatMap((entry) => [
        entry.field ?? '',
        entry.alsoField ?? '',
      ]),
    );
    expect(Object.keys(EXEMPT).filter((field) => covered.has(field))).toEqual(
      [],
    );
    expect(
      Object.keys(EXEMPT).filter((field) => !INVENTORY.includes(field)),
    ).toEqual([]);
  });

  it('names a parent switch for every row that can be hidden', () => {
    const wrong = SETTINGS_REGISTRY.filter(
      (entry) =>
        (entry.visible === undefined) !== (entry.parent === undefined) ||
        (entry.parent !== undefined &&
          settingEntry(entry.parent) === undefined),
    ).map((entry) => entry.id);
    expect(wrong).toEqual([]);
  });

  it('shows the rows below a switch only while it is on, as today', () => {
    const off = settings({ text_to_speech_active: false });
    const on = settings({
      text_to_speech_active: true,
      text_to_speech_weight: true,
    });
    const wholeGrams = settingEntry('speech.wholeGrams');
    expect(wholeGrams?.visible?.(off)).toBe(false);
    expect(wholeGrams?.visible?.(on)).toBe(true);
  });

  it('shows the archived waters only with the section of the waters', () => {
    const waters = SETTINGS_REGISTRY.find(
      (entry) => entry.field === 'show_archived_waters',
    );
    expect(waters?.parent).toBe('sections.water');
    expect(
      waters?.visible?.(settings({ show_water_section: false })),
    ).toBeFalse();
    expect(
      waters?.visible?.(settings({ show_water_section: true })),
    ).toBeTrue();
  });

  it('runs every visibility rule on the default settings', () => {
    const defaults = settings();
    for (const entry of SETTINGS_REGISTRY) {
      expect(typeof (entry.visible?.(defaults) ?? true))
        .withContext(entry.id)
        .toBe('boolean');
    }
  });

  it('opens a setting on its group page or on the device or log page that holds it', () => {
    const path = (id: string) => settingPath(settingEntry(id));
    expect(path('brew.wakeLock')).toBe('/home/profile/settings/bruehen');
    expect(path('devices.connectionMessages')).toBe(
      '/home/profile/settings/geraete',
    );
    expect(path('devices.scale')).toBe('/home/profile/settings/geraete/waage');
    expect(path('scale.commandDelay')).toBe(
      '/home/profile/settings/geraete/waage',
    );
    expect(path('graph.pressureAxis')).toBe(
      '/home/profile/settings/geraete/drucksensor',
    );
    expect(path('devices.temperature')).toBe(
      '/home/profile/settings/geraete/thermometer',
    );
    expect(path('refractometer.autoTest')).toBe(
      '/home/profile/settings/geraete/refraktometer',
    );
    expect(path('scale.maximizeOnTimerStart')).toBe(
      '/home/profile/settings/geraete/live-graph',
    );
    expect(path('graph.colorWeight')).toBe(
      '/home/profile/settings/geraete/live-graph',
    );
    expect(path('logs.bluetooth')).toBe('/home/profile/info/logs');
    expect(settingEntry('logs.bluetooth')?.group).toBe('info');
    expect(path('mills.connect')).toBe('/home/profile/mills');
    for (const id of ['webhook.active', 'webhook.bearerToken']) {
      expect(path(id))
        .withContext(id)
        .toBe('/home/profile/settings/datenschutz/webhook');
    }
  });

  it('lets the search not switch a switch that sets two values', () => {
    expect(settingEntry('scale.timerOnOpen')?.onlyInPlace).toBeTrue();
  });

  it('shows the two scale timer switches on their own only while they differ', () => {
    const stop = settingEntry('scale.stopTimerOnOpen');
    expect(stop?.visible?.(settings())).toBeFalse();
    expect(
      stop?.visible?.(settings({ bluetooth_scale_reset_timer_on_brew: false })),
    ).toBeTrue();
  });
});
