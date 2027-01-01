import type {
  PressureType,
  RefractometerType,
  ScaleType,
  TemperatureType,
} from '../../classes/devices';
import { BREW_DISPLAY_IMAGE_TYPE } from '../../enums/brews/brewDisplayImageType';
import { AI_PROVIDER_ENUM } from '../../enums/settings/aiProvider';
import { BREW_VIEW_ENUM } from '../../enums/settings/brewView';
import { TEST_TYPE_ENUM } from '../../enums/settings/refractometer';
import { STARTUP_VIEW_ENUM } from '../../enums/settings/startupView';
import { THEME_MODE_ENUM } from '../../enums/settings/themeMode';
import { VISUALIZER_SERVER_ENUM } from '../../enums/settings/visualizerServer';
import { WEBHOOK_AUTH_TYPE_ENUM } from '../../enums/settings/webhookAuthType';
import { IBeanPageFilter } from '../bean/iBeanPageFilter';
import { IBeanPageSort } from '../bean/iBeanPageSort';
import { IBrewGraphs } from '../brew/iBrewGraphs';
import { IBrewPageFilter } from '../brew/iBrewPageFilter';
import { IBrewPageSort } from '../brew/iBrewPageSort';
import { IConfig } from '../objectConfig/iObjectConfig';
import { IBeanParameter } from '../parameter/iBeanParameter';
import {
  IBrewParameter,
  IListViewBrewParameter,
} from '../parameter/iBrewParameter';
import { ICardView } from '../parameter/iCardView';
import { IManageBrewParameter } from '../parameter/iManageBrewParameter';
import { IOrderBrewParameter } from '../parameter/iOrderBrewParameter';
import { IPreparationPageSort } from '../preparation/iPreparationPageSort';
import { IGraphColors } from './iGraphColors';
import { IKnownBluetoothDevice } from './iKnownBluetoothDevice';
import { IDrinkScale, IScaleSetup } from './iScaleSetup';
import { IStatisticsSettings } from './iStatisticsSettings';
import { IUserProfile } from './iUserProfile';

export interface BrewByWeightWebhookConfig {
  active: boolean;
  url: string;
  authType: WEBHOOK_AUTH_TYPE_ENUM;
  bearerToken: string;
  basicUsername: string;
  basicPassword: string;
  customHeaderName: string;
  customHeaderValue: string;
  // Pre-fills brew_beverage_quantity at brew start if not already set.
  defaultTargetWeight: number;
  // When true, uses predictive lag-learning to fire before target weight,
  // compensating for drip-through. Lag is learned and stored automatically.
  predictiveMode: boolean;
  // Auto-updated after each brew when predictiveMode is on. Start: 0.5s.
  learnedLagTime: number;
}

export interface ISettings {
  // Properties
  graph_colors: IGraphColors;
  brew_view: BREW_VIEW_ENUM;
  startup_view: STARTUP_VIEW_ENUM;
  date_format: string;
  theme_mode: THEME_MODE_ENUM;
  black_and_white: boolean;
  reduce_motion: boolean;
  statistics: IStatisticsSettings;
  user: IUserProfile;

  language: string;
  manage_parameters: IManageBrewParameter;
  default_last_coffee_parameters: IBrewParameter;
  repeat_coffee_parameters: IBrewParameter;
  visible_list_view_parameters: IListViewBrewParameter;
  /** The views of the brew card of the template; missing as delivered. */
  card_view?: ICardView<keyof IListViewBrewParameter>;
  brew_order: IOrderBrewParameter;

  bean_manage_parameters: IBeanParameter;
  bean_visible_list_view_parameters: IBeanParameter;
  /** The views of the bean card; missing as delivered. */
  bean_card_view?: ICardView<keyof IBeanParameter>;
  /**
   * Suggestions to join bags of the same coffee the user has declined:
   * `name:<search key>` or `bag:<bagKey>`.
   */
  bean_pack_suggestions_declined: string[];
  /** Names, as search keys, not to suggest as a shared accessory again. */
  accessory_suggestions_declined: string[];
  matomo_analytics: boolean;
  matomo_analytics_id: string;
  matomo_analytics_last_question: number;
  matomo_initial_data_tracked: boolean;
  meticulous_help_was_shown: boolean;
  qr_scanner_information: boolean;
  track_brew_coordinates: boolean;
  fast_brew_repeat: boolean;
  brew_milliseconds: boolean;
  brew_milliseconds_leading_digits: number;
  image_quality: number;
  brew_rating: number;
  brew_rating_steps: number;
  bean_rating: number;
  bean_rating_steps: number;
  show_archived_brews_on_dashboard: boolean;

  show_archived_beans: boolean;
  show_archived_brews: boolean;
  show_archived_mills: boolean;
  show_archived_preparations: boolean;
  show_archived_green_beans: boolean;
  show_archived_roasting_machines: boolean;
  show_archived_waters: boolean;
  /** The sort of the vessel list, which the vessel chooser follows. */
  vessel_list_order: {
    sort: 'name' | 'lastUsed' | 'brews' | 'own';
    reversed: boolean;
  };
  show_archived_graphs: boolean;

  freeze_coffee_beans: boolean;

  track_caffeine_consumption: boolean;

  brew_timer_start_delay_time: number;
  brew_timer_start_delay_active: boolean;

  brew_save_automatic_active: boolean;
  brew_save_automatic_active_delay: number;

  show_roasting_section: boolean;
  show_water_section: boolean;
  show_accessory_section: boolean;
  show_graph_section: boolean;
  use_numeric_keyboard_for_grind_size: boolean;

  brew_filter: {
    OPEN: IBrewPageFilter;
    ARCHIVED: IBrewPageFilter;
  };

  bean_filter: {
    OPEN: IBeanPageFilter;
    ARCHIVED: IBeanPageFilter;
    FROZEN: IBeanPageFilter;
  };

  bean_filter_selection: {
    OPEN: IBeanPageFilter;
    ARCHIVED: IBeanPageFilter;
    FROZEN: IBeanPageFilter;
  };

  bean_sort: {
    OPEN: IBeanPageSort;
    ARCHIVED: IBeanPageSort;
    FROZEN: IBeanPageSort;
  };

  preparation_sort: {
    OPEN: IPreparationPageSort;
    ARCHIVED: IPreparationPageSort;
  };

  brew_sort: {
    OPEN: IBrewPageSort;
    ARCHIVED: IBrewPageSort;
  };

  bean_sort_selection: {
    OPEN: IBeanPageSort;
    ARCHIVED: IBeanPageSort;
    FROZEN: IBeanPageSort;
  };

  bean_collapsed: {
    OPEN: boolean;
    ARCHIVED: boolean;
    FROZEN: boolean;
  };
  brew_collapsed: {
    OPEN: boolean;
    ARCHIVED: boolean;
  };

  green_bean_sort: {
    OPEN: IBeanPageSort;
    ARCHIVED: IBeanPageSort;
  };

  graph: {
    ESPRESSO: IBrewGraphs;
    FILTER: IBrewGraphs;
  };

  graph_time: {
    ESPRESSO: {
      NORMAL_SCREEN: number;
      FULL_SCREEN: number;
    };
    FILTER: {
      NORMAL_SCREEN: number;
      FULL_SCREEN: number;
    };
  };

  graph_weight: {
    ESPRESSO: {
      upper: number;
      lower: number;
    };
    FILTER: {
      upper: number;
      lower: number;
    };
  };
  graph_flow: {
    ESPRESSO: {
      upper: number;
      lower: number;
    };
    FILTER: {
      upper: number;
      lower: number;
    };
  };
  graph_pressure: {
    upper: number;
    lower: number;
  };

  welcome_page_showed: boolean;

  wake_lock: boolean;

  config: IConfig;

  scale_id: string;
  scale_type: ScaleType;
  bluetooth_scale_stay_connected: boolean;
  bluetooth_scale_tare_on_brew: boolean;
  bluetooth_scale_tare_on_start_timer: boolean;
  bluetooth_scale_reset_timer_on_brew: boolean;
  bluetooth_scale_stop_timer_on_brew: boolean;
  bluetooth_scale_maximize_on_start_timer: boolean;
  bluetooth_ignore_negative_values: boolean;
  bluetooth_ignore_anomaly_values: boolean;
  bluetooth_command_delay: number;
  acaia_heartbeat_command_delay: number;
  bluetooth_scale_espresso_stop_on_no_weight_change: boolean;
  bluetooth_scale_espresso_stop_on_no_weight_change_min_flow: number;
  bluetooth_scale_listening_threshold_start: number;
  bluetooth_scale_listening_threshold_active: boolean;
  bluetooth_scale_ignore_weight_button_active: boolean;
  bluetooth_scale_first_drip_threshold: number;
  bluetooth_scale_espresso_just_one_cup: boolean;
  bluetooth_scale_acaia_connection_mode: string;

  maximize_hide_value_cards_on_maximize_screen: boolean;
  /** See keptLiveParts(); missing until somebody has chosen it. */
  live_view_parts?: 'both' | 'numbers' | 'graph';

  pressure_id: string;
  pressure_type: PressureType;
  pressure_threshold_active: boolean;
  pressure_threshold_bar: number;
  pressure_stay_connected: boolean;
  pressure_threshold_stop_shot_active: boolean;
  pressure_threshold_stop_shot_bar: number;

  temperature_id: string;
  temperature_type: TemperatureType;
  temperature_threshold_active: boolean;
  temperature_threshold_temp: number;
  temperature_stay_connected: boolean;

  refractometer_id: string;
  refractometer_type: RefractometerType;
  refractometer_stay_connected: boolean;
  refractometer_test_type: TEST_TYPE_ENUM;
  refractometer_auto_test: boolean;
  refractometer_test_number: number;

  /** Devices found and connected before; the ones in use are the *_id fields. */
  known_bluetooth_devices: IKnownBluetoothDevice[];
  /**
   * The scales by what they are used for; missing in settings from before
   * two scales, where the scale in use is the one for everything.
   */
  scale_setups?: IScaleSetup[];
  /** Missing until one is chosen; only a known scale counts, see drinkScaleWays. */
  drink_scale?: IDrinkScale;

  currency: string;
  brew_display_image_type: BREW_DISPLAY_IMAGE_TYPE;
  best_brew: boolean;

  visualizer_active: boolean;
  visualizer_url: string;
  visualizer_server: VISUALIZER_SERVER_ENUM;
  visualizer_username: string;
  visualizer_password: string;
  visualizer_upload_automatic: boolean;

  brew_by_weight_webhook: BrewByWeightWebhookConfig;

  ai_provider: AI_PROVIDER_ENUM;
  cloud_ai_api_key: string;
  cloud_ai_model: string;
  cloud_ai_prompt_appendix: string;
  cloud_ai_base_url: string;

  show_backup_issues: boolean;

  text_to_speech_active: boolean;
  text_to_speech_interval_rate: number;
  text_to_speech_rate: number;
  text_to_speech_pitch: number;
  text_to_speech_weight: boolean;
  text_to_speech_whole_grams: boolean;
  text_to_speech_brew_time: boolean;
  text_to_speech_brew_time_interval: number;
  text_to_speech_brew_start_end: boolean;

  haptic_feedback_active: boolean;
  haptic_feedback_brew_started: boolean;
  haptic_feedback_brew_stopped: boolean;
  haptic_feedback_tare: boolean;

  brew_timer_show_hours: boolean;
  brew_timer_show_minutes: boolean;

  bluetooth_devices_show_connection_messages: boolean;
  /** Whether the scales, sensors and machines write their log. */
  bluetooth_log: boolean;
}
