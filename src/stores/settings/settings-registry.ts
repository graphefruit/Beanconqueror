import { AI_PROVIDER_ENUM } from '../../enums/settings/aiProvider';
import { TEST_TYPE_ENUM } from '../../enums/settings/refractometer';
import { WEBHOOK_AUTH_TYPE_ENUM } from '../../enums/settings/webhookAuthType';
import { ISettings } from '../../interfaces/settings/iSettings';
import { DeepReadonly } from '../core/read-only';
import { isAcaiaOpenMode } from './acaia-mode-rules';
import { isCloudAiProvider } from './ai-provider-rules';
import { globalScaleValueShown, readSetups } from './scale-role-rules';
import { scaleTimerOnOpen } from './settings-view-rules';

/** The groups of the settings in the profile hub. */
export type SettingsGroup =
  | 'geraete'
  | 'bruehen'
  | 'bohnen'
  | 'daten'
  | 'allgemein'
  | 'darstellung'
  | 'datenschutz'
  | 'info';

/** Where the search finds something: a group of the settings, or the equipment beside them. */
export type SearchGroup = SettingsGroup | 'ausruestung';

/**
 * What a row needs of the device or platform to be shown at all: speech
 * output (iOS and Android), Apple Health, iOS, folder access (Android, iOS
 * app) and a scale for filter that weighs twice.
 */
export type SettingCapability =
  'speech' | 'health' | 'ios' | 'folders' | 'secondWeight';

/** A `link` leads to a page outside of the settings. */
export type SettingKind =
  'toggle' | 'select' | 'number' | 'text' | 'color' | 'action' | 'link';

/** A stored settings field, nested ones as a dotted path. */
export type SettingsField = keyof ISettings | `${keyof ISettings}.${string}`;

type SettingsView = DeepReadonly<ISettings>;

/**
 * One setting that can be changed in the app. The texts are translation keys;
 * `section` is the anchor of the subheading within the group. A row that is
 * shown only while `visible` holds names in `parent` the setting that shows
 * it.
 */
export interface SettingEntry {
  readonly id: string;
  readonly group: SearchGroup;
  readonly section: string;
  readonly kind: SettingKind;
  readonly labelKey: string;
  readonly descKey?: string;
  readonly searchKey?: string;
  readonly field?: SettingsField;
  readonly visible?: (settings: SettingsView) => boolean;
  readonly parent?: string;
  readonly requires?: SettingCapability;
  /** A second stored value the same control sets, e.g. the value of a switch. */
  readonly alsoField?: SettingsField;
  /**
   * Changing it does more than store the value (a question, a permission, a
   * device or other data), so a search hit leads to it instead of switching
   * it.
   */
  readonly onlyInPlace?: true;
}

type Row = Omit<SettingEntry, 'group' | 'section'>;

export const GROUP_LABEL_KEYS: Readonly<Record<SearchGroup, string>> = {
  ausruestung: 'PROFILE_GROUP_EQUIPMENT',
  geraete: 'SETTINGS_GROUP.DEVICES',
  bruehen: 'SETTINGS_GROUP.BREWING',
  bohnen: 'SETTINGS_GROUP.BEANS',
  daten: 'SETTINGS_GROUP.DATA',
  allgemein: 'SETTINGS_GROUP.GENERAL',
  darstellung: 'SETTINGS_GROUP.APPEARANCE',
  datenschutz: 'SETTINGS_GROUP.PRIVACY',
  info: 'SETTINGS_GROUP.INFO',
};

function rows(
  group: SearchGroup,
  section: string,
  list: readonly Row[],
): SettingEntry[] {
  return list.map((row) => ({ group, section, ...row }));
}

const speechOn = (s: SettingsView): boolean => s.text_to_speech_active;
const hapticOn = (s: SettingsView): boolean => s.haptic_feedback_active;
const visualizerOn = (s: SettingsView): boolean => s.visualizer_active;
const webhookOn = (s: SettingsView): boolean => s.brew_by_weight_webhook.active;
const webhookAuth =
  (type: WEBHOOK_AUTH_TYPE_ENUM) =>
  (s: SettingsView): boolean =>
    webhookOn(s) && s.brew_by_weight_webhook.authType === type;
const cloudAi = (s: SettingsView): boolean => isCloudAiProvider(s.ai_provider);

const DEVICES = 'PAGE_SETTINGS_TAB_BLUETOOTH_';
const MILLS_TITLE = 'NAV_MILL';
const AXES = 'PAGE_SETTINGS_TAB_BLUETOOTH_SCALE_GRAPHS_';
const WEBHOOK = 'BREW_BY_WEIGHT_WEBHOOK.';
const STEPPER = 'SETTINGS_STEPPER.';

/** Every setting with a control today, in the order of the hub. */
export const SETTINGS_REGISTRY: readonly SettingEntry[] = [
  ...rows('geraete', 'all-devices', [
    {
      id: 'devices.connectionMessages',
      kind: 'toggle',
      field: 'bluetooth_devices_show_connection_messages',
      labelKey: 'DEVICES.CONNECTION_MESSAGES',
      descKey: 'DEVICES.CONNECTION_MESSAGES_HINT',
    },
  ]),
  ...rows('geraete', 'scale', [
    {
      id: 'devices.scale',
      kind: 'action',
      field: 'scale_id',
      labelKey: `${DEVICES}SCALE`,
    },
    {
      id: 'scale.stayConnected',
      kind: 'toggle',
      // Shown once a scale is set up, on the page of that scale.
      visible: (s) =>
        readSetups(s).length > 0 && globalScaleValueShown(s, false),
      parent: 'devices.scale',
      field: 'bluetooth_scale_stay_connected',
      labelKey: 'SMART_SCALE_STAY_CONNECTED_ON_APP_MINIMIZE',
    },
    {
      id: 'scale.tareOnOpen',
      kind: 'toggle',
      field: 'bluetooth_scale_tare_on_brew',
      labelKey: 'SMART_SCALE_TARE_ON_BREW',
      searchKey: 'SETTINGS_SEARCH.TARE_SYNONYMS',
    },
    {
      id: 'scale.timerOnOpen',
      kind: 'toggle',
      // Sets two values, which the search would not both switch.
      onlyInPlace: true,
      field: 'bluetooth_scale_stop_timer_on_brew',
      alsoField: 'bluetooth_scale_reset_timer_on_brew',
      labelKey: 'SMART_SCALE_STOP_AND_RESET_TIMER_ON_BREW',
    },
    {
      id: 'scale.tareOnTimerStart',
      kind: 'toggle',
      field: 'bluetooth_scale_tare_on_start_timer',
      labelKey: 'SMART_SCALE_TARE_ON_START_TIMER',
      searchKey: 'SETTINGS_SEARCH.TARE_SYNONYMS',
    },
    {
      id: 'scale.startAtWeight',
      kind: 'number',
      field: 'bluetooth_scale_listening_threshold_active',
      alsoField: 'bluetooth_scale_listening_threshold_start',
      labelKey: `${STEPPER}TIMER_START_AT_WEIGHT`,
      descKey: 'SMART_SCALE_AUTO_START_LISTENING_DESCRIPTION',
      searchKey: 'SMART_SCALE_AUTO_START_LISTENING',
    },
    {
      id: 'scale.espressoStop',
      kind: 'number',
      field: 'bluetooth_scale_espresso_stop_on_no_weight_change',
      alsoField: 'bluetooth_scale_espresso_stop_on_no_weight_change_min_flow',
      labelKey: `${STEPPER}ESPRESSO_STOP_BELOW`,
      descKey: 'SMART_SCALE_ESPRESSO_STOP_BELOW_HINT',
      searchKey: 'SMART_SCALE_ESPRESSO_STOP_ON_NO_WEIGHT_CHANGE',
    },
    {
      id: 'scale.ignoreWeightButton',
      kind: 'toggle',
      field: 'bluetooth_scale_ignore_weight_button_active',
      labelKey: 'SMART_SCALE_IGNORE_INCOMING_WEIGHT',
      descKey: 'SMART_SCALE_IGNORE_INCOMING_WEIGHT_TOOLTIP',
    },
    {
      id: 'scale.firstDrip',
      kind: 'number',
      field: 'bluetooth_scale_first_drip_threshold',
      labelKey: 'SMART_SCALE_FIRST_DRIP_THRESHOLD',
      descKey: 'SMART_SCALE_FIRST_DRIP_THRESHOLD_TOOLTIP',
    },
    {
      id: 'scale.espressoOneCup',
      kind: 'toggle',
      field: 'bluetooth_scale_espresso_just_one_cup',
      labelKey: 'SMART_SCALE_ESPRESSO_WEIGHT_DOUBLING_JUST_ONE_CUP_TITLE',
      descKey: 'SMART_SCALE_ESPRESSO_WEIGHT_DOUBLING_JUST_ONE_CUP_DESCRIPTION',
    },
  ]),
  ...rows('geraete', 'scale-expert', [
    {
      id: 'scale.stopTimerOnOpen',
      kind: 'toggle',
      field: 'bluetooth_scale_stop_timer_on_brew',
      labelKey: 'SMART_SCALE_STOP_TIMER_ON_BREW',
      visible: (s) => scaleTimerOnOpen(s) === 'mixed',
      parent: 'scale.timerOnOpen',
    },
    {
      id: 'scale.resetTimerOnOpen',
      kind: 'toggle',
      field: 'bluetooth_scale_reset_timer_on_brew',
      labelKey: 'SMART_SCALE_RESET_TIMER_ON_BREW',
      visible: (s) => scaleTimerOnOpen(s) === 'mixed',
      parent: 'scale.timerOnOpen',
    },
    {
      id: 'scale.commandDelay',
      kind: 'number',
      visible: (s) => globalScaleValueShown(s, false),
      parent: 'devices.scale',
      field: 'bluetooth_command_delay',
      labelKey: 'SMART_SCALE_COMMAND_DELAY',
      descKey: 'SMART_SCALE_COMMAND_DELAY_TOOLTIP',
    },
    {
      id: 'scale.acaiaConnectionMode',
      kind: 'select',
      visible: (s) => globalScaleValueShown(s, true),
      parent: 'devices.scale',
      field: 'bluetooth_scale_acaia_connection_mode',
      labelKey: 'SMART_SCALE_ACAIA_CONNECTION_MODE_TITLE',
      descKey: 'SMART_SCALE_ACAIA_CONNECTION_MODE_HINT',
    },
    {
      id: 'scale.acaiaHeartbeat',
      kind: 'number',
      visible: (s) =>
        globalScaleValueShown(s, true) &&
        !isAcaiaOpenMode(s.bluetooth_scale_acaia_connection_mode),
      parent: 'scale.acaiaConnectionMode',
      field: 'acaia_heartbeat_command_delay',
      labelKey: 'SMART_SCALE_ACAIA_HEARTBEAT_TIMER',
      descKey: 'SMART_SCALE_ACAIA_HEARTBEAT_TIMER_TOOLTIP',
    },
  ]),
  ...rows('geraete', 'pressure', [
    {
      id: 'devices.pressure',
      kind: 'action',
      field: 'pressure_id',
      labelKey: `${DEVICES}PRESSURE`,
    },
    {
      id: 'pressure.stayConnected',
      kind: 'toggle',
      visible: (s) => s.pressure_id !== '',
      parent: 'devices.pressure',
      field: 'pressure_stay_connected',
      labelKey: 'PRESSURE.STAY_CONNECTED_ON_APP_MINIMIZE',
    },
    {
      id: 'pressure.startAtPressure',
      kind: 'number',
      field: 'pressure_threshold_active',
      alsoField: 'pressure_threshold_bar',
      labelKey: `${STEPPER}TIMER_START_AT_PRESSURE`,
      searchKey: 'PRESSURE_THRESHOLD_ACTIVE',
    },
    {
      id: 'pressure.stopAtPressure',
      kind: 'number',
      field: 'pressure_threshold_stop_shot_active',
      alsoField: 'pressure_threshold_stop_shot_bar',
      labelKey: `${STEPPER}TIMER_STOP_BELOW_PRESSURE`,
      descKey: 'PRESSURE_THRESHOLD_STOP_ACTIVE_DESCRIPTION',
      searchKey: 'PRESSURE_THRESHOLD_STOP_ACTIVE',
    },
    {
      id: 'graph.pressureAxis',
      kind: 'number',
      field: 'graph_pressure',
      labelKey: 'PAGE_SETTINGS_TAB_BLUETOOTH_PRESSURE_GRAPHS_AXIS_RANGE',
      descKey: 'PAGE_SETTINGS_TAB_BLUETOOTH_PRESSURE_GRAPHS_AXIS_DESCRIPTION',
    },
  ]),
  ...rows('geraete', 'temperature', [
    {
      id: 'devices.temperature',
      kind: 'action',
      field: 'temperature_id',
      labelKey: `${DEVICES}TEMPERATURE`,
    },
    {
      id: 'temperature.stayConnected',
      kind: 'toggle',
      visible: (s) => s.temperature_id !== '',
      parent: 'devices.temperature',
      field: 'temperature_stay_connected',
      labelKey: 'TEMPERATURE.STAY_CONNECTED_ON_APP_MINIMIZE',
    },
    {
      id: 'temperature.startAtTemperature',
      kind: 'number',
      field: 'temperature_threshold_active',
      alsoField: 'temperature_threshold_temp',
      labelKey: `${STEPPER}TIMER_START_AT_TEMPERATURE`,
      searchKey: 'TEMPERATURE.THRESHOLD_ACTIVE',
    },
  ]),
  ...rows('geraete', 'refractometer', [
    {
      id: 'devices.refractometer',
      kind: 'action',
      field: 'refractometer_id',
      labelKey: `${DEVICES}REFRACTOMETER`,
    },
    {
      id: 'refractometer.stayConnected',
      kind: 'toggle',
      visible: (s) => s.refractometer_id !== '',
      parent: 'devices.refractometer',
      field: 'refractometer_stay_connected',
      labelKey: 'REFRACTOMETER.STAY_CONNECTED_ON_APP_MINIMIZE',
    },
    {
      id: 'refractometer.autoTest',
      onlyInPlace: true,
      kind: 'toggle',
      field: 'refractometer_auto_test',
      labelKey: 'REFRACTOMETER.AUTO_TEST',
      descKey: 'REFRACTOMETER.AUTO_TEST_DESCRIPTION',
    },
    {
      id: 'refractometer.testType',
      kind: 'select',
      field: 'refractometer_test_type',
      labelKey: 'REFRACTOMETER.TEST_TYPE',
    },
    {
      id: 'refractometer.testNumber',
      kind: 'number',
      field: 'refractometer_test_number',
      labelKey: 'REFRACTOMETER.TEST_NUMBER',
      visible: (s) => s.refractometer_test_type === TEST_TYPE_ENUM.AVERAGE,
      parent: 'refractometer.testType',
    },
  ]),
  ...rows('geraete', 'live-graph', [
    {
      id: 'scale.maximizeOnTimerStart',
      kind: 'toggle',
      field: 'bluetooth_scale_maximize_on_start_timer',
      labelKey: 'SMART_SCALE_MAXIMIZE_ON_START_TIMER',
    },
    {
      id: 'scale.hideValueCards',
      kind: 'toggle',
      field: 'maximize_hide_value_cards_on_maximize_screen',
      labelKey: 'HIDE_VALUE_CARDS_ON_MAXIMIZED_SCREEN',
    },
  ]),
  ...rows('geraete', 'filter-curves', [
    {
      id: 'graph.filterWeight',
      kind: 'toggle',
      field: 'graph.FILTER.weight',
      labelKey: 'BREW_FLOW_WEIGHT',
    },
    {
      id: 'graph.filterCalcFlow',
      kind: 'toggle',
      field: 'graph.FILTER.calc_flow',
      labelKey: 'BREW_FLOW_WEIGHT_PER_SECOND',
    },
    {
      id: 'graph.filterRealtimeFlow',
      kind: 'toggle',
      field: 'graph.FILTER.realtime_flow',
      labelKey: 'BREW_FLOW_WEIGHT_REALTIME',
    },
    {
      id: 'graph.filterWeightSecond',
      requires: 'secondWeight',
      kind: 'toggle',
      field: 'graph.FILTER.weightSecond',
      labelKey: 'BREW_FLOW_WEIGHT_SECOND',
    },
    {
      id: 'graph.filterRealtimeFlowSecond',
      requires: 'secondWeight',
      kind: 'toggle',
      field: 'graph.FILTER.realtime_flowSecond',
      labelKey: 'BREW_FLOW_WEIGHT_REALTIME_SECOND',
    },
  ]),
  ...rows('geraete', 'espresso-curves', [
    {
      id: 'graph.espressoWeight',
      kind: 'toggle',
      field: 'graph.ESPRESSO.weight',
      labelKey: 'BREW_FLOW_WEIGHT',
    },
    {
      id: 'graph.espressoCalcFlow',
      kind: 'toggle',
      field: 'graph.ESPRESSO.calc_flow',
      labelKey: 'BREW_FLOW_WEIGHT_PER_SECOND',
    },
    {
      id: 'graph.espressoRealtimeFlow',
      kind: 'toggle',
      field: 'graph.ESPRESSO.realtime_flow',
      labelKey: 'BREW_FLOW_WEIGHT_REALTIME',
    },
  ]),
  ...rows('geraete', 'axes', [
    {
      id: 'graph.filterWeightAxis',
      kind: 'number',
      field: 'graph_weight.FILTER',
      labelKey: `${AXES}FILTER_WEIGHT`,
      descKey: `${AXES}AXIS_DESCRIPTION`,
    },
    {
      id: 'graph.filterFlowAxis',
      kind: 'number',
      field: 'graph_flow.FILTER',
      labelKey: `${AXES}FILTER_FLOW`,
      descKey: `${AXES}AXIS_DESCRIPTION`,
    },
    {
      id: 'graph.espressoWeightAxis',
      kind: 'number',
      field: 'graph_weight.ESPRESSO',
      labelKey: `${AXES}ESPRESSO_WEIGHT`,
      descKey: `${AXES}AXIS_DESCRIPTION`,
    },
    {
      id: 'graph.espressoFlowAxis',
      kind: 'number',
      field: 'graph_flow.ESPRESSO',
      labelKey: `${AXES}ESPRESSO_FLOW`,
      descKey: `${AXES}AXIS_DESCRIPTION`,
    },
    {
      id: 'graph.filterTimeAxis',
      kind: 'number',
      field: 'graph_time.FILTER.NORMAL_SCREEN',
      labelKey: `${AXES}TIME_FILTER_AXIS_NORMAL_SCREEN`,
      descKey: `${AXES}TIME_START_DESCRIPTION`,
    },
    {
      id: 'graph.filterTimeAxisFullScreen',
      kind: 'number',
      field: 'graph_time.FILTER.FULL_SCREEN',
      labelKey: `${AXES}TIME_FILTER_AXIS_FULL_SCREEN_SCREEN`,
      descKey: `${AXES}TIME_START_DESCRIPTION`,
    },
    {
      id: 'graph.espressoTimeAxis',
      kind: 'number',
      field: 'graph_time.ESPRESSO.NORMAL_SCREEN',
      labelKey: `${AXES}TIME_ESPRESSO_AXIS_NORMAL_SCREEN`,
      descKey: `${AXES}TIME_START_DESCRIPTION`,
    },
    {
      id: 'graph.espressoTimeAxisFullScreen',
      kind: 'number',
      field: 'graph_time.ESPRESSO.FULL_SCREEN',
      labelKey: `${AXES}TIME_ESPRESSO_AXIS_FULL_SCREEN_SCREEN`,
      descKey: `${AXES}TIME_START_DESCRIPTION`,
    },
  ]),
  ...rows('geraete', 'colors', [
    {
      id: 'graph.colorWeight',
      kind: 'color',
      field: 'graph_colors.weight',
      labelKey: 'BREW_FLOW_WEIGHT',
      descKey: 'GRAPH_COLORS',
    },
    {
      id: 'graph.colorFlow',
      kind: 'color',
      field: 'graph_colors.flowPerSecond',
      labelKey: 'BREW_FLOW_WEIGHT_PER_SECOND',
      descKey: 'GRAPH_COLORS',
    },
    {
      id: 'graph.colorRealtimeFlow',
      kind: 'color',
      field: 'graph_colors.realtimeFlow',
      labelKey: 'BREW_FLOW_WEIGHT_REALTIME',
      descKey: 'GRAPH_COLORS',
    },
    {
      id: 'graph.colorPressure',
      kind: 'color',
      field: 'graph_colors.pressure',
      labelKey: 'BREW_PRESSURE_FLOW',
      descKey: 'GRAPH_COLORS',
    },
    {
      id: 'graph.colorTemperature',
      kind: 'color',
      field: 'graph_colors.temperature',
      labelKey: 'BREW_TEMPERATURE_REALTIME',
      descKey: 'GRAPH_COLORS',
    },
    {
      id: 'graph.colorWaterDispensed',
      kind: 'color',
      field: 'graph_colors.waterDispensed',
      labelKey: 'BREW_FLOW_WATER_DISPENSED_VOLUME',
      descKey: 'GRAPH_COLORS',
    },
    {
      id: 'graph.colorWaterFlow',
      kind: 'color',
      field: 'graph_colors.waterDispensedFlowSecond',
      labelKey: 'BREW_FLOW_WATER_DISPENSED_REALTIME',
      descKey: 'GRAPH_COLORS',
    },
  ]),
  ...rows('bruehen', 'timer', [
    {
      id: 'brew.milliseconds',
      kind: 'select',
      field: 'brew_milliseconds',
      alsoField: 'brew_milliseconds_leading_digits',
      labelKey: 'SETTINGS_TIME.DISPLAY',
      descKey: 'SETTINGS_TIME.DISPLAY_DESCRIPTION',
      searchKey: 'PAGE_SETTINGS_BREW_ENABLE_MILLISECONDS',
    },
    {
      id: 'brew.startDelay',
      kind: 'number',
      field: 'brew_timer_start_delay_active',
      alsoField: 'brew_timer_start_delay_time',
      labelKey: `${STEPPER}START_DELAY`,
      descKey: `${STEPPER}START_DELAY_HINT`,
      searchKey: 'PAGE_SETTINGS_BREW_TIMER_START_DELAY_ACTIVE',
    },
    {
      id: 'brew.saveAutomatic',
      kind: 'number',
      field: 'brew_save_automatic_active',
      alsoField: 'brew_save_automatic_active_delay',
      labelKey: `${STEPPER}SAVE_AUTOMATIC`,
      descKey: `${STEPPER}SAVE_AUTOMATIC_HINT`,
      searchKey: 'PAGE_SETTINGS_BREW_TIMER_SAVE_AUTOMATIC_TITLE',
    },
    {
      id: 'brew.wakeLock',
      kind: 'toggle',
      field: 'wake_lock',
      labelKey: 'PAGE_SETTINGS_WAKE_LOCK',
    },
  ]),
  ...rows('bruehen', 'card', [
    {
      id: 'brew.best',
      kind: 'toggle',
      field: 'best_brew',
      labelKey: 'PAGE_SETTINGS_BEST_BREW',
      descKey: 'PAGE_SETTINGS_BEST_BREW_DESCRIPTION',
    },
    {
      id: 'brew.imageType',
      kind: 'select',
      field: 'brew_display_image_type',
      labelKey: 'SETTINGS_ROW.BREW_CARD_IMAGE',
    },
    {
      id: 'brew.fastRepeat',
      kind: 'toggle',
      field: 'fast_brew_repeat',
      labelKey: 'PAGE_SETTINGS_FAST_REPEAT',
      descKey: 'PAGE_SETTINGS_FAST_REPEAT_DESCRIPTION',
    },
    {
      id: 'brew.numericGrindKeyboard',
      kind: 'toggle',
      field: 'use_numeric_keyboard_for_grind_size',
      labelKey: 'PAGE_SETTINGS_USE_NUERMIC_KEYBOARD_FOR_GRIND_SIZE',
      descKey: 'PAGE_SETTINGS_USE_NUERMIC_KEYBOARD_FOR_GRIND_SIZE_DESCRIPTION',
      searchKey: 'SETTINGS_SEARCH.NUMERIC_KEYBOARD_SYNONYMS',
    },
  ]),
  ...rows('bruehen', 'rating', [
    {
      id: 'brew.rating',
      kind: 'select',
      field: 'brew_rating',
      alsoField: 'brew_rating_steps',
      labelKey: 'PAGE_SETTINGS_BREW_RATING',
      descKey: 'PAGE_SETTINGS_BREW_RATING_TOOLTIP',
    },
  ]),
  ...rows('bohnen', 'stock', [
    {
      id: 'beans.currency',
      kind: 'select',
      field: 'currency',
      labelKey: 'PAGE_SETTINGS_CURRENCY',
    },
    {
      id: 'beans.freeze',
      kind: 'toggle',
      field: 'freeze_coffee_beans',
      labelKey: 'ACTIVE_BEAN_FREEZING_FEATURE',
    },
  ]),
  ...rows('bohnen', 'rating', [
    {
      id: 'beans.rating',
      kind: 'select',
      field: 'bean_rating',
      alsoField: 'bean_rating_steps',
      labelKey: 'PAGE_SETTINGS_BEAN_RATING',
      descKey: 'PAGE_SETTINGS_BEAN_RATING_TOOLTIP',
    },
  ]),
  ...rows('daten', 'transfer', [
    {
      id: 'data.import',
      kind: 'action',
      labelKey: 'DATA_BACKUP.IMPORT_FILE',
      descKey: 'DATA_BACKUP.REPLACES_ALL',
    },
    {
      id: 'data.export',
      kind: 'action',
      labelKey: 'DATA_BACKUP.EXPORT_NOW',
      descKey: 'DATA_BACKUP.EXPORT_HINT',
    },
    {
      id: 'data.folderImport',
      requires: 'folders',
      kind: 'action',
      labelKey: 'FULL_IMPORT_FROM_DIRECTORY',
      descKey: 'FULL_IMPORT_FROM_DIRECTORY_DESCRIPTION',
    },
    {
      id: 'data.folderExport',
      requires: 'folders',
      kind: 'action',
      labelKey: 'FULL_EXPORT_TO_DIRECTORY',
      descKey: 'FULL_EXPORT_TO_DIRECTORY_DESCRIPTION',
    },
    {
      id: 'data.findBackups',
      kind: 'action',
      labelKey: 'FIND_AUTOMATIC_BACKUP_FILES',
      descKey: 'FIND_AUTOMATIC_BACKUP_FILES_DESCRIPTION',
    },
  ]),
  ...rows('daten', 'excel', [
    { id: 'data.excelExport', kind: 'action', labelKey: 'EXCEL_EXPORT' },
    {
      id: 'data.beansExcelImport',
      kind: 'action',
      labelKey: 'IMPORT_ROASTED_BEANS_EXCEL',
    },
    {
      id: 'data.greenBeansExcelImport',
      kind: 'action',
      labelKey: 'IMPORT_GREEN_BEANS_EXCEL',
      visible: (s) => s.show_roasting_section,
      parent: 'sections.roasting',
    },
    {
      id: 'data.excelTemplates',
      kind: 'action',
      labelKey: 'DOWNLOAD_IMPORT_EXCEL_TEMPLATES',
    },
  ]),
  ...rows('daten', 'storage', [
    {
      id: 'data.imageQuality',
      kind: 'number',
      field: 'image_quality',
      labelKey: 'PAGE_SETTINGS_IMAGE_QUALITY',
      descKey: 'PAGE_SETTINGS_IMAGE_QUALITY_TOOLTIP',
    },
    {
      id: 'data.backupIssues',
      kind: 'toggle',
      field: 'show_backup_issues',
      labelKey: 'PAGE_SETTINGS_SHOW_BACKUP_ISSUES',
      descKey: 'PAGE_SETTINGS_SHOW_BACKUP_ISSUES_DESCRIPTION',
    },
  ]),
  ...rows('allgemein', 'you', [
    {
      id: 'general.nickname',
      kind: 'text',
      field: 'user.nickname',
      labelKey: 'SETTINGS_ROW.NICKNAME',
      descKey: 'SETTINGS_ROW.NICKNAME_HINT',
    },
  ]),
  ...rows('allgemein', 'language', [
    {
      id: 'general.language',
      kind: 'select',
      field: 'language',
      labelKey: 'PAGE_SETTINGS_LANGUAGE',
    },
    {
      id: 'general.dateFormat',
      kind: 'select',
      field: 'date_format',
      labelKey: 'PAGE_SETTINGS_DATE_FORMAT',
    },
  ]),
  ...rows('allgemein', 'start', [
    {
      id: 'general.startupView',
      kind: 'select',
      field: 'startup_view',
      labelKey: 'PAGE_SETTINGS_STARTUP_VIEW',
    },
  ]),
  ...rows('allgemein', 'sections', [
    {
      id: 'sections.roasting',
      kind: 'toggle',
      field: 'show_roasting_section',
      labelKey: 'NAV_ROASTING_SECTION',
      descKey: 'PROFILE_ROASTING_DESCRIPTION',
    },
    {
      id: 'sections.water',
      onlyInPlace: true,
      kind: 'toggle',
      field: 'show_water_section',
      labelKey: 'NAV_WATER_SECTION',
      descKey: 'PROFILE_WATER_DESCRIPTION',
    },
    {
      id: 'sections.graphs',
      kind: 'toggle',
      field: 'show_graph_section',
      labelKey: 'NAV_GRAPH_SECTION',
      descKey: 'PROFILE_GRAPHS_DESCRIPTION',
    },
  ]),
  ...rows('allgemein', 'archive', [
    {
      id: 'archive.beans',
      kind: 'toggle',
      field: 'show_archived_beans',
      labelKey: 'PAGE_SETTINGS_SHOW_ARCHIVED_BEANS',
    },
    {
      id: 'archive.greenBeans',
      kind: 'toggle',
      field: 'show_archived_green_beans',
      labelKey: 'PAGE_SETTINGS_SHOW_ARCHIVED_GREEN_BEANS',
      visible: (s) => s.show_roasting_section,
      parent: 'sections.roasting',
    },
    {
      id: 'archive.brews',
      kind: 'toggle',
      field: 'show_archived_brews',
      labelKey: 'PAGE_SETTINGS_SHOW_ARCHIVED_BREWS',
    },
    {
      id: 'archive.graphs',
      kind: 'toggle',
      field: 'show_archived_graphs',
      labelKey: 'PAGE_SETTINGS_SHOW_ARCHIVED_GRAPHS',
      visible: (s) => s.show_graph_section,
      parent: 'sections.graphs',
    },
    {
      id: 'archive.brewsOnHome',
      kind: 'toggle',
      field: 'show_archived_brews_on_dashboard',
      labelKey: 'PAGE_SETTINGS_HIDE_ARCHIVED_BREWS_DASHBOARD',
      descKey: 'PAGE_SETTINGS_HIDE_ARCHIVED_BREWS_DASHBOARD_DESCRIPTION',
    },
    {
      id: 'archive.preparations',
      kind: 'toggle',
      field: 'show_archived_preparations',
      labelKey: 'PAGE_SETTINGS_SHOW_ARCHIVED_PREPARATIONS',
    },
    {
      id: 'archive.mills',
      kind: 'toggle',
      field: 'show_archived_mills',
      labelKey: 'PAGE_SETTINGS_SHOW_ARCHIVED_MILLS',
    },
    {
      id: 'archive.roastingMachines',
      kind: 'toggle',
      field: 'show_archived_roasting_machines',
      labelKey: 'PAGE_SETTINGS_SHOW_ARCHIVED_ROASTING_MACHINES',
      visible: (s) => s.show_roasting_section,
      parent: 'sections.roasting',
    },
    {
      id: 'archive.waters',
      kind: 'toggle',
      field: 'show_archived_waters',
      labelKey: 'PAGE_SETTINGS_SHOW_ARCHIVED_WATERS',
      visible: (s) => s.show_water_section,
      parent: 'sections.water',
    },
  ]),
  ...rows('allgemein', 'statistics', [
    {
      id: 'statistics.beanDateField',
      kind: 'select',
      field: 'statistics.bean_date_field',
      labelKey: 'PAGE_SETTINGS_STATISTIC_BEAN_DATE_FIELD',
    },
    {
      id: 'statistics.archivedPreparations',
      kind: 'toggle',
      field: 'statistics.show_archived_preparations',
      labelKey: 'SETTINGS_ROW.COUNT_ARCHIVED_PREPARATIONS',
    },
    {
      id: 'statistics.archivedMills',
      kind: 'toggle',
      field: 'statistics.show_archived_mills',
      labelKey: 'SETTINGS_ROW.COUNT_ARCHIVED_MILLS',
    },
  ]),
  ...rows('darstellung', 'appearance', [
    {
      id: 'appearance.theme',
      kind: 'select',
      field: 'theme_mode',
      labelKey: 'PAGE_SETTINGS_THEME_MODE',
    },
    {
      id: 'appearance.reduceMotion',
      kind: 'toggle',
      field: 'reduce_motion',
      labelKey: 'PAGE_SETTINGS_REDUCE_MOTION',
      descKey: 'PAGE_SETTINGS_REDUCE_MOTION_DESCRIPTION',
    },
  ]),
  ...rows('darstellung', 'speech', [
    {
      id: 'speech.active',
      requires: 'speech',
      kind: 'toggle',
      field: 'text_to_speech_active',
      labelKey: 'TEXT_TO_SPEECH.ACTIVATE',
    },
    {
      id: 'speech.weight',
      requires: 'speech',
      kind: 'number',
      field: 'text_to_speech_weight',
      alsoField: 'text_to_speech_interval_rate',
      labelKey: `${STEPPER}SPEAK_WEIGHT`,
      searchKey: 'TEXT_TO_SPEECH.WEIGHT',
      visible: speechOn,
      parent: 'speech.active',
    },
    {
      id: 'speech.wholeGrams',
      requires: 'speech',
      kind: 'toggle',
      field: 'text_to_speech_whole_grams',
      labelKey: 'TEXT_TO_SPEECH.WHOLE_GRAMS',
      descKey: 'TEXT_TO_SPEECH.WHOLE_GRAMS_DESCRIPTION',
      visible: (s) => speechOn(s) && s.text_to_speech_weight,
      parent: 'speech.weight',
    },
    {
      id: 'speech.brewTime',
      requires: 'speech',
      kind: 'number',
      field: 'text_to_speech_brew_time',
      alsoField: 'text_to_speech_brew_time_interval',
      labelKey: `${STEPPER}SPEAK_BREW_TIME`,
      searchKey: 'TEXT_TO_SPEECH.BREW_TIME',
      visible: speechOn,
      parent: 'speech.active',
    },
    {
      id: 'speech.startEnd',
      requires: 'speech',
      kind: 'toggle',
      field: 'text_to_speech_brew_start_end',
      labelKey: 'TEXT_TO_SPEECH.BREW_START_END',
      visible: speechOn,
      parent: 'speech.active',
    },
    {
      id: 'speech.pitch',
      requires: 'speech',
      kind: 'number',
      field: 'text_to_speech_pitch',
      labelKey: 'TEXT_TO_SPEECH.PITCH',
      visible: speechOn,
      parent: 'speech.active',
    },
    {
      id: 'speech.rate',
      requires: 'speech',
      kind: 'number',
      field: 'text_to_speech_rate',
      labelKey: 'TEXT_TO_SPEECH.RATE',
      visible: speechOn,
      parent: 'speech.active',
    },
  ]),
  ...rows('darstellung', 'vibration', [
    {
      id: 'haptic.active',
      kind: 'toggle',
      field: 'haptic_feedback_active',
      labelKey: 'HAPTIC_FEEDBACK.ACTIVATE',
    },
    {
      id: 'haptic.brewStarted',
      kind: 'toggle',
      field: 'haptic_feedback_brew_started',
      labelKey: 'HAPTIC_FEEDBACK.BREW_STARTED',
      visible: hapticOn,
      parent: 'haptic.active',
    },
    {
      id: 'haptic.brewStopped',
      kind: 'toggle',
      field: 'haptic_feedback_brew_stopped',
      labelKey: 'HAPTIC_FEEDBACK.BREW_STOPPED',
      visible: hapticOn,
      parent: 'haptic.active',
    },
    {
      id: 'haptic.tare',
      kind: 'toggle',
      field: 'haptic_feedback_tare',
      labelKey: 'HAPTIC_FEEDBACK.TARE',
      visible: hapticOn,
      parent: 'haptic.active',
    },
  ]),
  ...rows('datenschutz', 'leaves-device', [
    {
      id: 'privacy.analytics',
      onlyInPlace: true,
      kind: 'toggle',
      field: 'matomo_analytics',
      labelKey: 'SETTINGS_ROW.ANALYTICS',
      descKey: 'SETTINGS_ROW.ANALYTICS_HINT',
    },
    {
      id: 'privacy.caffeine',
      onlyInPlace: true,
      requires: 'health',
      kind: 'toggle',
      field: 'track_caffeine_consumption',
      labelKey: 'SETTINGS_ROW.CAFFEINE',
      descKey: 'SETTINGS_ROW.CAFFEINE_HINT',
      searchKey: 'PAGE_SETTINGS_TRACK_CAFFEINE_CONSUMPTION',
    },
  ]),
  ...rows('datenschutz', 'visualizer', [
    {
      id: 'visualizer.active',
      kind: 'toggle',
      field: 'visualizer_active',
      labelKey: 'VISUALIZER.ACTIVATE',
    },
    {
      id: 'visualizer.server',
      kind: 'select',
      field: 'visualizer_server',
      labelKey: 'VISUALIZER.CHOOSE_SERVER',
      visible: visualizerOn,
      parent: 'visualizer.active',
    },
    {
      id: 'visualizer.url',
      kind: 'text',
      field: 'visualizer_url',
      labelKey: 'VISUALIZER.URL',
      visible: visualizerOn,
      parent: 'visualizer.active',
    },
    {
      id: 'visualizer.username',
      kind: 'text',
      field: 'visualizer_username',
      labelKey: 'VISUALIZER.USERNAME',
      visible: visualizerOn,
      parent: 'visualizer.active',
    },
    {
      id: 'visualizer.password',
      kind: 'text',
      field: 'visualizer_password',
      labelKey: 'VISUALIZER.PASSWORD',
      visible: visualizerOn,
      parent: 'visualizer.active',
    },
    {
      id: 'visualizer.uploadAutomatic',
      kind: 'toggle',
      field: 'visualizer_upload_automatic',
      labelKey: 'VISUALIZER.UPLOAD_AUTOMATIC',
      descKey: 'VISUALIZER.UPLOAD_AUTOMATIC_TOOLTIP',
      visible: visualizerOn,
      parent: 'visualizer.active',
    },
  ]),
  ...rows('datenschutz', 'ai', [
    {
      id: 'ai.provider',
      kind: 'select',
      field: 'ai_provider',
      labelKey: 'AI_PROVIDER',
    },
    {
      id: 'ai.apiKey',
      kind: 'text',
      field: 'cloud_ai_api_key',
      labelKey: 'CLOUD_AI_API_KEY',
      visible: cloudAi,
      parent: 'ai.provider',
    },
    {
      id: 'ai.model',
      kind: 'select',
      field: 'cloud_ai_model',
      labelKey: 'CLOUD_AI_MODEL',
      visible: cloudAi,
      parent: 'ai.provider',
    },
    {
      id: 'ai.promptAppendix',
      kind: 'select',
      field: 'cloud_ai_prompt_appendix',
      labelKey: 'CLOUD_AI_PROMPT_APPENDIX',
      visible: cloudAi,
      parent: 'ai.provider',
    },
    {
      id: 'ai.baseUrl',
      kind: 'text',
      field: 'cloud_ai_base_url',
      labelKey: 'CLOUD_AI_BASE_URL',
      visible: (s) => s.ai_provider === AI_PROVIDER_ENUM.CUSTOM,
      parent: 'ai.provider',
    },
  ]),
  ...rows('datenschutz', 'webhook', [
    {
      id: 'webhook.active',
      kind: 'toggle',
      field: 'brew_by_weight_webhook.active',
      labelKey: `${WEBHOOK}ACTIVATE`,
      descKey: `${WEBHOOK}ACTIVATE_TOOLTIP`,
    },
    {
      id: 'webhook.defaultTargetWeight',
      kind: 'number',
      field: 'brew_by_weight_webhook.defaultTargetWeight',
      labelKey: `${WEBHOOK}DEFAULT_TARGET_WEIGHT`,
      descKey: `${WEBHOOK}DEFAULT_TARGET_WEIGHT_TOOLTIP`,
      visible: webhookOn,
      parent: 'webhook.active',
    },
    {
      id: 'webhook.predictiveMode',
      kind: 'toggle',
      field: 'brew_by_weight_webhook.predictiveMode',
      labelKey: `${WEBHOOK}PREDICTIVE_MODE`,
      descKey: `${WEBHOOK}PREDICTIVE_MODE_TOOLTIP`,
      visible: webhookOn,
      parent: 'webhook.active',
    },
    {
      id: 'webhook.url',
      kind: 'text',
      field: 'brew_by_weight_webhook.url',
      labelKey: `${WEBHOOK}URL`,
      visible: webhookOn,
      parent: 'webhook.active',
    },
    {
      id: 'webhook.authType',
      kind: 'select',
      field: 'brew_by_weight_webhook.authType',
      labelKey: `${WEBHOOK}AUTH_TYPE`,
      visible: webhookOn,
      parent: 'webhook.active',
    },
    {
      id: 'webhook.bearerToken',
      kind: 'text',
      field: 'brew_by_weight_webhook.bearerToken',
      labelKey: `${WEBHOOK}BEARER_TOKEN`,
      visible: webhookAuth(WEBHOOK_AUTH_TYPE_ENUM.BEARER),
      parent: 'webhook.authType',
    },
    {
      id: 'webhook.basicUsername',
      kind: 'text',
      field: 'brew_by_weight_webhook.basicUsername',
      labelKey: `${WEBHOOK}BASIC_USERNAME`,
      visible: webhookAuth(WEBHOOK_AUTH_TYPE_ENUM.BASIC),
      parent: 'webhook.authType',
    },
    {
      id: 'webhook.basicPassword',
      kind: 'text',
      field: 'brew_by_weight_webhook.basicPassword',
      labelKey: `${WEBHOOK}BASIC_PASSWORD`,
      visible: webhookAuth(WEBHOOK_AUTH_TYPE_ENUM.BASIC),
      parent: 'webhook.authType',
    },
    {
      id: 'webhook.customHeaderName',
      kind: 'text',
      field: 'brew_by_weight_webhook.customHeaderName',
      labelKey: `${WEBHOOK}CUSTOM_HEADER_NAME`,
      visible: webhookAuth(WEBHOOK_AUTH_TYPE_ENUM.HEADER),
      parent: 'webhook.authType',
    },
    {
      id: 'webhook.customHeaderValue',
      kind: 'text',
      field: 'brew_by_weight_webhook.customHeaderValue',
      labelKey: `${WEBHOOK}CUSTOM_HEADER_VALUE`,
      visible: webhookAuth(WEBHOOK_AUTH_TYPE_ENUM.HEADER),
      parent: 'webhook.authType',
    },
  ]),
  ...rows('datenschutz', 'stays-on-device', [
    {
      id: 'privacy.brewCoordinates',
      onlyInPlace: true,
      kind: 'toggle',
      field: 'track_brew_coordinates',
      labelKey: 'SETTINGS_ROW.BREW_LOCATION',
      descKey: 'SETTINGS_ROW.BREW_LOCATION_HINT',
      searchKey: 'PAGE_SETTINGS_TRACK_BREW_COORDINATES',
    },
  ]),
  ...rows('info', 'logs', [
    {
      id: 'logs.bluetooth',
      onlyInPlace: true,
      kind: 'toggle',
      field: 'bluetooth_log',
      labelKey: 'SETTINGS_ROW.BLUETOOTH_LOG',
      descKey: 'SETTINGS_ROW.BLUETOOTH_LOG_HINT',
    },
  ]),
  // A Bluetooth grinder is connected at its mill, not under the devices.
  ...rows('ausruestung', 'mills', [
    {
      id: 'mills.connect',
      kind: 'link',
      labelKey: MILLS_TITLE,
      searchKey: 'GRINDER.SEARCH_WORDS',
    },
  ]),
];

const BY_ID = new Map(SETTINGS_REGISTRY.map((entry) => [entry.id, entry]));

export function settingEntry(id: string): SettingEntry | undefined {
  return BY_ID.get(id);
}

export const SETTINGS_PATH = '/home/profile/settings';

/** The page with the Bluetooth log switch in Info & help. */
export const LOGS_PATH = '/home/profile/info/logs';

/** The page of the brew by weight webhook, below Privacy & connections. */
export const WEBHOOK_PATH = `${SETTINGS_PATH}/datenschutz/webhook`;

/** Sections whose controls are on a page of their own, not on the group page. */
const SECTION_PAGES: Readonly<Record<string, string>> = {
  scale: `${SETTINGS_PATH}/geraete/waage`,
  'scale-expert': `${SETTINGS_PATH}/geraete/waage`,
  pressure: `${SETTINGS_PATH}/geraete/drucksensor`,
  temperature: `${SETTINGS_PATH}/geraete/thermometer`,
  refractometer: `${SETTINGS_PATH}/geraete/refraktometer`,
  'live-graph': `${SETTINGS_PATH}/geraete/live-graph`,
  'filter-curves': `${SETTINGS_PATH}/geraete/live-graph`,
  'espresso-curves': `${SETTINGS_PATH}/geraete/live-graph`,
  axes: `${SETTINGS_PATH}/geraete/live-graph`,
  colors: `${SETTINGS_PATH}/geraete/live-graph`,
  logs: LOGS_PATH,
  webhook: WEBHOOK_PATH,
  mills: '/home/profile/mills',
};

const LIVE_GRAPH_TITLE = 'DEVICES.LIVE_GRAPH';

/** The page below the group, and the title within it, of a section. */
const SECTION_PATH_KEYS: Readonly<Record<string, readonly string[]>> = {
  scale: ['DEVICES.KIND.SCALE'],
  'scale-expert': ['DEVICES.KIND.SCALE', 'DEVICES.SECTION.EXPERT'],
  pressure: ['DEVICES.KIND.PRESSURE'],
  temperature: ['DEVICES.KIND.TEMPERATURE'],
  refractometer: ['DEVICES.KIND.REFRACTOMETER'],
  'live-graph': [LIVE_GRAPH_TITLE],
  'filter-curves': [
    LIVE_GRAPH_TITLE,
    'PAGE_SETTINGS_TAB_BLUETOOTH_SCALE_SHOW_GRAPHS_FILTER',
  ],
  'espresso-curves': [
    LIVE_GRAPH_TITLE,
    'PAGE_SETTINGS_TAB_BLUETOOTH_SCALE_SHOW_GRAPHS_ESPRESSO',
  ],
  axes: [LIVE_GRAPH_TITLE, 'PAGE_SETTINGS_TAB_BLUETOOTH_SCALE_GRAPHS_AXIS'],
  colors: [LIVE_GRAPH_TITLE, 'GRAPH_COLORS'],
  logs: ['NAV_LOGS'],
  webhook: ['PAGE_SETTINGS_BREW_BY_WEIGHT_WEBHOOK_SECTION'],
  mills: [MILLS_TITLE],
};

/**
 * Where a setting is, as text keys: its group, the page and title it is under,
 * and the setting that shows it. It tells apart settings of the same name.
 */
export function settingPathKeys(entry: SettingEntry): string[] {
  const parent =
    entry.parent === undefined ? undefined : settingEntry(entry.parent);
  return [
    GROUP_LABEL_KEYS[entry.group],
    ...(SECTION_PATH_KEYS[entry.section] ?? []),
    ...(parent === undefined ? [] : [parent.labelKey]),
  ];
}

/** The page that holds the control of a setting: its group or a page below. */
export function settingPath(
  entry: Pick<SettingEntry, 'group' | 'section'>,
): string {
  return SECTION_PAGES[entry.section] ?? `${SETTINGS_PATH}/${entry.group}`;
}
