import {
  DEFAULT_GRAPH_COLORS,
  replaceFormerDefaults,
} from '../../data/defaultGraphColors';
import { BEAN_SORT_AFTER } from '../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../enums/beans/beanSortOrder';
import { BREW_DISPLAY_IMAGE_TYPE } from '../../enums/brews/brewDisplayImageType';
import { BREW_SORT_AFTER } from '../../enums/brews/brewSortAfter';
import { BREW_SORT_ORDER } from '../../enums/brews/brewSortOrder';
import { PREPARATION_SORT_AFTER } from '../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../enums/preparations/preparationSortOrder';
import { AI_PROVIDER_ENUM } from '../../enums/settings/aiProvider';
import { BREW_VIEW_ENUM } from '../../enums/settings/brewView';
import { EXPERIENCE_MODE_ENUM } from '../../enums/settings/experienceMode';
import { TEST_TYPE_ENUM } from '../../enums/settings/refractometer';
import { STARTUP_VIEW_ENUM } from '../../enums/settings/startupView';
import { THEME_MODE_ENUM } from '../../enums/settings/themeMode';
import { VISUALIZER_SERVER_ENUM } from '../../enums/settings/visualizerServer';
import { WEBHOOK_AUTH_TYPE_ENUM } from '../../enums/settings/webhookAuthType';
import { IBeanPageFilter } from '../../interfaces/bean/iBeanPageFilter';
import { IBeanPageSort } from '../../interfaces/bean/iBeanPageSort';
import { IBrewGraphs } from '../../interfaces/brew/iBrewGraphs';
import { IBrewPageFilter } from '../../interfaces/brew/iBrewPageFilter';
import { IBrewPageSort } from '../../interfaces/brew/iBrewPageSort';
import { IBeanParameter } from '../../interfaces/parameter/iBeanParameter';
import { IListViewBrewParameter } from '../../interfaces/parameter/iBrewParameter';
import { ICardView } from '../../interfaces/parameter/iCardView';
import { IPreparationPageSort } from '../../interfaces/preparation/iPreparationPageSort';
import { IGraphColors } from '../../interfaces/settings/iGraphColors';
import { IKnownBluetoothDevice } from '../../interfaces/settings/iKnownBluetoothDevice';
import {
  IDrinkScale,
  IScaleSetup,
} from '../../interfaces/settings/iScaleSetup';
import {
  BrewByWeightWebhookConfig,
  ISettings,
} from '../../interfaces/settings/iSettings';
import { IUserProfile } from '../../interfaces/settings/iUserProfile';
import { noBeanFilter } from '../../stores/beans/bean-sheet-rules';
import { storedBluetoothLog } from '../../stores/settings/bluetooth-log-rules';
import { storedKnownDevices } from '../../stores/settings/known-device-rules';
import {
  PressureType,
  RefractometerType,
  ScaleType,
  TemperatureType,
} from '../devices';
import { Config } from '../objectConfig/objectConfig';
import { BeanListViewParameter } from '../parameter/beanListViewParameter';
import { BeanManageParameter } from '../parameter/beanManageParameter';
import { DefaultBrewParameter } from '../parameter/defaultBrewParameter';
import { ListViewBrewParameter } from '../parameter/listViewBrewParameter';
import { ManageBrewParameter } from '../parameter/manageBrewParameter';
import { withNewerOn } from '../parameter/newer-switches';
import { OrderBrewParameter } from '../parameter/orderBrewParameter';
import { RepeatBrewParameter } from '../parameter/repeatBrewParameter';
import { storedTexts } from '../storedFields';
import { StatisticsSettings } from './statisticsSettings';
import { WEBHOOK_LAG } from './webhook-lag';

/** The webhook of a new installation; a stored lag stays as it is. */
function newWebhook(): BrewByWeightWebhookConfig {
  return {
    active: false,
    url: '',
    authType: WEBHOOK_AUTH_TYPE_ENUM.NONE,
    bearerToken: '',
    basicUsername: '',
    basicPassword: '',
    customHeaderName: '',
    customHeaderValue: '',
    defaultTargetWeight: 0,
    predictiveMode: false,
    learnedLagTime: WEBHOOK_LAG,
  };
}

export class Settings implements ISettings {
  public graph_colors: IGraphColors;
  public theme_mode: THEME_MODE_ENUM;
  /** Everything in black and white only, in light and dark mode. */
  public black_and_white: boolean;
  /** Less motion in addition to the system's "reduce motion". */
  public reduce_motion: boolean;
  public brew_view: BREW_VIEW_ENUM;
  public startup_view: STARTUP_VIEW_ENUM;
  public date_format: string;
  public statistics: StatisticsSettings;
  public user: IUserProfile;

  public matomo_analytics: boolean;
  public matomo_analytics_id: string;
  public matomo_analytics_last_question: number;
  public matomo_initial_data_tracked: boolean;
  public meticulous_help_was_shown: boolean;
  public qr_scanner_information: boolean;
  public manage_parameters: ManageBrewParameter;
  public default_last_coffee_parameters: DefaultBrewParameter;
  public repeat_coffee_parameters: RepeatBrewParameter;
  public visible_list_view_parameters: ListViewBrewParameter;
  /** Only stored once the views of the brew card were changed. */
  declare public card_view?: ICardView<keyof IListViewBrewParameter>;
  public brew_order: OrderBrewParameter;

  public bean_manage_parameters: BeanManageParameter;
  public bean_visible_list_view_parameters: BeanListViewParameter;
  /** Only stored once the views of the bean card were changed. */
  declare public bean_card_view?: ICardView<keyof IBeanParameter>;
  public bean_pack_suggestions_declined: string[];
  public accessory_suggestions_declined: string[];
  public config: Config;
  public language: string;
  public track_brew_coordinates: boolean;
  public fast_brew_repeat: boolean;
  public brew_milliseconds: boolean;
  public brew_milliseconds_leading_digits: number;
  public image_quality: number;
  public brew_rating: number;
  public brew_rating_steps: number;
  public bean_rating: number;
  public bean_rating_steps: number;

  public show_archived_beans: boolean;
  public show_archived_brews: boolean;
  public show_archived_mills: boolean;
  public show_archived_preparations: boolean;
  public show_archived_green_beans: boolean;
  public show_archived_roasting_machines: boolean;
  public show_archived_waters: boolean;
  public vessel_list_order: ISettings['vessel_list_order'];
  public show_archived_brews_on_dashboard: boolean;
  public show_archived_graphs: boolean;
  public brew_timer_start_delay_time: number;
  public brew_timer_start_delay_active: boolean;

  public brew_save_automatic_active: boolean;
  public brew_save_automatic_active_delay: number;

  public use_numeric_keyboard_for_grind_size: boolean;

  public welcome_page_showed: boolean;
  public track_caffeine_consumption: boolean;
  public brew_filter: {
    OPEN: IBrewPageFilter;
    ARCHIVED: IBrewPageFilter;
  };

  public bean_filter: {
    OPEN: IBeanPageFilter;
    ARCHIVED: IBeanPageFilter;
    FROZEN: IBeanPageFilter;
  };
  public bean_filter_selection: {
    OPEN: IBeanPageFilter;
    ARCHIVED: IBeanPageFilter;
    FROZEN: IBeanPageFilter;
  };

  public bean_sort: {
    OPEN: IBeanPageSort;
    ARCHIVED: IBeanPageSort;
    FROZEN: IBeanPageSort;
  };

  public preparation_sort: {
    OPEN: IPreparationPageSort;
    ARCHIVED: IPreparationPageSort;
  };

  public brew_sort: {
    OPEN: IBrewPageSort;
    ARCHIVED: IBrewPageSort;
  };

  public bean_sort_selection = {
    OPEN: {} as IBeanPageSort,
    ARCHIVED: {} as IBeanPageSort,
    FROZEN: {} as IBeanPageSort,
  };

  public bean_collapsed: {
    OPEN: boolean;
    ARCHIVED: boolean;
    FROZEN: boolean;
  };
  public brew_collapsed: {
    OPEN: boolean;
    ARCHIVED: boolean;
  };

  public green_bean_sort: {
    OPEN: IBeanPageSort;
    ARCHIVED: IBeanPageSort;
  };

  public graph: {
    ESPRESSO: IBrewGraphs;
    FILTER: IBrewGraphs;
  };

  public graph_time: {
    ESPRESSO: {
      NORMAL_SCREEN: number;
      FULL_SCREEN: number;
    };
    FILTER: {
      NORMAL_SCREEN: number;
      FULL_SCREEN: number;
    };
  };

  public graph_weight: {
    ESPRESSO: {
      upper: number;
      lower: number;
    };
    FILTER: {
      upper: number;
      lower: number;
    };
  };
  public graph_flow: {
    ESPRESSO: {
      upper: number;
      lower: number;
    };
    FILTER: {
      upper: number;
      lower: number;
    };
  };

  public graph_pressure: {
    upper: number;
    lower: number;
  };

  public wake_lock: boolean;

  public show_roasting_section: boolean;
  public show_water_section: boolean;
  public show_accessory_section: boolean;
  public show_graph_section: boolean;

  public freeze_coffee_beans: boolean;

  public scale_id: string;
  public scale_type: ScaleType;

  public bluetooth_scale_stay_connected: boolean;
  public bluetooth_scale_tare_on_brew: boolean;
  public bluetooth_scale_tare_on_start_timer: boolean;
  public bluetooth_scale_reset_timer_on_brew: boolean;
  public bluetooth_scale_stop_timer_on_brew: boolean;
  public bluetooth_scale_maximize_on_start_timer: boolean;
  public bluetooth_ignore_negative_values: boolean;
  public bluetooth_ignore_anomaly_values: boolean;
  public bluetooth_command_delay: number;
  public acaia_heartbeat_command_delay: number;
  public bluetooth_scale_espresso_stop_on_no_weight_change: boolean;
  public bluetooth_scale_espresso_stop_on_no_weight_change_min_flow: number;
  public bluetooth_scale_listening_threshold_start: number;
  public bluetooth_scale_listening_threshold_active: boolean;
  public bluetooth_scale_ignore_weight_button_active: boolean;
  public bluetooth_scale_first_drip_threshold: number;
  public bluetooth_scale_espresso_just_one_cup: boolean;
  public bluetooth_scale_acaia_connection_mode: string;

  public maximize_hide_value_cards_on_maximize_screen: boolean;
  declare public live_view_parts?: ISettings['live_view_parts'];

  public pressure_id: string;
  public pressure_type: PressureType;
  public pressure_threshold_active: boolean;
  public pressure_threshold_bar: number;
  public pressure_stay_connected: boolean;

  public pressure_threshold_stop_shot_active: boolean;
  public pressure_threshold_stop_shot_bar: number;

  public temperature_id: string;
  public temperature_type: TemperatureType;
  public temperature_threshold_active: boolean;
  public temperature_threshold_temp: number;
  public temperature_stay_connected: boolean;

  public refractometer_id: string;
  public refractometer_type: RefractometerType;
  public refractometer_test_type: TEST_TYPE_ENUM;
  public refractometer_auto_test: boolean;
  public refractometer_test_number: number;
  public refractometer_stay_connected: boolean;

  public known_bluetooth_devices: IKnownBluetoothDevice[];
  /** Left out until a second scale is set up; see readSetups. */
  public scale_setups?: IScaleSetup[];
  public drink_scale?: IDrinkScale;

  public currency: string;
  public brew_display_image_type: BREW_DISPLAY_IMAGE_TYPE;
  public best_brew: boolean;

  public visualizer_active: boolean;
  public visualizer_url: string;
  public visualizer_server: VISUALIZER_SERVER_ENUM;
  public visualizer_username: string;
  public visualizer_password: string;
  public visualizer_upload_automatic: boolean;

  public brew_by_weight_webhook: BrewByWeightWebhookConfig;

  public ai_provider: AI_PROVIDER_ENUM;
  public cloud_ai_api_key: string;
  public cloud_ai_model: string;
  public cloud_ai_prompt_appendix: string;
  public cloud_ai_base_url: string;

  public show_backup_issues: boolean;

  public text_to_speech_active: boolean;
  public text_to_speech_rate: number;
  public text_to_speech_pitch: number;
  public text_to_speech_interval_rate: number;
  public text_to_speech_weight: boolean;
  public text_to_speech_whole_grams: boolean;
  public text_to_speech_brew_time: boolean;
  /** How often the brew time is said, in seconds (0.25–5). */
  public text_to_speech_brew_time_interval: number;
  public text_to_speech_brew_start_end: boolean;

  public haptic_feedback_active: boolean;
  public haptic_feedback_brew_started: boolean;
  public haptic_feedback_brew_stopped: boolean;
  public haptic_feedback_tare: boolean;

  public brew_timer_show_hours: boolean;
  public brew_timer_show_minutes: boolean;
  public bluetooth_devices_show_connection_messages: boolean;
  public bluetooth_log: boolean;
  public GET_BEAN_FILTER(): IBeanPageFilter {
    return noBeanFilter(this.bean_rating);
  }

  public GET_BREW_FILTER(): IBrewPageFilter {
    const upperRating: number = this.brew_rating;

    return {
      mill: [],
      bean: [],
      method_of_preparation: [],
      method_of_preparation_tools: [],
      water: [],
      favourite: false,
      best_brew: false,
      chart_data: false,
      profiles: [],
      rating: {
        upper: upperRating,
        lower: -1,
      },
    } as IBrewPageFilter;
  }

  public GET_BREW_GRAPHS(): IBrewGraphs {
    return {
      weight: true,
      calc_flow: true,
      realtime_flow: true,
      pressure: true,
      temperature: true,
      weightSecond: true,
      realtime_flowSecond: true,
    } as IBrewGraphs;
  }

  constructor() {
    this.brew_view = BREW_VIEW_ENUM.SINGLE_PAGE;
    this.startup_view = STARTUP_VIEW_ENUM.HOME_PAGE;
    this.date_format = 'DD.MM.YYYY';
    this.statistics = new StatisticsSettings();
    this.config = new Config();
    // Default for new installations.
    this.user = {
      experience_mode: EXPERIENCE_MODE_ENUM.BEGINNER,
      nickname: '',
      whats_new_seen: '',
      mode_hint_pending: false,
    };

    this.manage_parameters = new ManageBrewParameter();
    this.default_last_coffee_parameters = new DefaultBrewParameter();
    this.visible_list_view_parameters = new ListViewBrewParameter();
    this.repeat_coffee_parameters = new RepeatBrewParameter();

    this.brew_order = new OrderBrewParameter();

    this.bean_manage_parameters = new BeanManageParameter();
    this.bean_visible_list_view_parameters = new BeanListViewParameter();
    this.bean_pack_suggestions_declined = [];
    this.accessory_suggestions_declined = [];

    this.language = '';
    this.matomo_analytics = undefined;
    this.matomo_analytics_id = '';
    this.matomo_analytics_last_question = 0;
    this.matomo_initial_data_tracked = false;
    this.meticulous_help_was_shown = false;

    this.qr_scanner_information = false;

    this.track_brew_coordinates = false;
    this.fast_brew_repeat = false;
    this.brew_milliseconds = false;
    this.show_archived_beans = true;
    this.show_archived_brews = true;
    this.show_archived_mills = true;
    this.show_archived_preparations = true;
    this.show_archived_green_beans = true;
    this.show_archived_roasting_machines = true;
    this.show_archived_waters = true;
    this.vessel_list_order = { sort: 'name', reversed: false };
    this.show_archived_brews_on_dashboard = true;
    this.show_archived_graphs = true;
    this.brew_timer_start_delay_time = 1;
    this.brew_timer_start_delay_active = false;

    this.brew_save_automatic_active = false;
    this.brew_save_automatic_active_delay = 5;

    this.track_caffeine_consumption = false;

    this.show_roasting_section = false;
    this.show_water_section = false;
    this.show_accessory_section = false;
    this.show_graph_section = false;

    this.freeze_coffee_beans = false;

    this.use_numeric_keyboard_for_grind_size = false;

    this.brew_filter = {
      OPEN: {} as IBrewPageFilter,
      ARCHIVED: {} as IBrewPageFilter,
    };

    this.bean_filter = {
      OPEN: {} as IBeanPageFilter,
      ARCHIVED: {} as IBeanPageFilter,
      FROZEN: {} as IBeanPageFilter,
    };
    this.bean_filter_selection = {
      OPEN: {} as IBeanPageFilter,
      ARCHIVED: {} as IBeanPageFilter,
      FROZEN: {} as IBeanPageFilter,
    };

    this.bean_sort = {
      OPEN: {} as IBeanPageSort,
      ARCHIVED: {} as IBeanPageSort,
      FROZEN: {} as IBeanPageSort,
    };
    this.preparation_sort = {
      OPEN: {
        sort_after: PREPARATION_SORT_AFTER.UNKNOWN,
        sort_order: PREPARATION_SORT_ORDER.UNKNOWN,
      },
      ARCHIVED: {
        sort_after: PREPARATION_SORT_AFTER.UNKNOWN,
        sort_order: PREPARATION_SORT_ORDER.UNKNOWN,
      },
    };
    this.brew_sort = {
      OPEN: {} as IBrewPageSort,
      ARCHIVED: {} as IBrewPageSort,
    };

    this.bean_sort_selection = {
      OPEN: {} as IBeanPageSort,
      ARCHIVED: {} as IBeanPageSort,
      FROZEN: {} as IBeanPageSort,
    };

    this.bean_collapsed = {
      OPEN: false,
      ARCHIVED: false,
      FROZEN: false,
    };
    this.brew_collapsed = {
      OPEN: false,
      ARCHIVED: false,
    };
    this.green_bean_sort = {
      OPEN: {} as IBeanPageSort,
      ARCHIVED: {} as IBeanPageSort,
    };

    this.graph = {
      ESPRESSO: {} as IBrewGraphs,
      FILTER: {} as IBrewGraphs,
    };

    this.graph.ESPRESSO = this.GET_BREW_GRAPHS();
    this.graph.FILTER = this.GET_BREW_GRAPHS();
    this.graph.FILTER.realtime_flow = false;
    this.graph_time = {
      ESPRESSO: {
        NORMAL_SCREEN: 20,
        FULL_SCREEN: 60,
      },
      FILTER: {
        NORMAL_SCREEN: 20,
        FULL_SCREEN: 60,
      },
    };

    this.graph_weight = {
      ESPRESSO: {
        lower: 0,
        upper: 50,
      },
      FILTER: {
        lower: 0,
        upper: 300,
      },
    };
    this.graph_flow = {
      ESPRESSO: {
        lower: 0,
        upper: 2.5,
      },
      FILTER: {
        lower: 0,
        upper: 20,
      },
    };

    this.graph_pressure = {
      lower: 0,
      upper: 9,
    };

    this.brew_rating = 5;
    this.brew_rating_steps = 1;
    this.bean_rating = 5;
    this.bean_rating_steps = 1;

    this.brew_filter.OPEN = this.GET_BREW_FILTER();
    this.brew_filter.ARCHIVED = this.GET_BREW_FILTER();

    this.bean_filter.OPEN = this.GET_BEAN_FILTER();
    this.bean_filter.ARCHIVED = this.GET_BEAN_FILTER();
    this.bean_filter.FROZEN = this.GET_BEAN_FILTER();

    this.bean_filter_selection.OPEN = this.GET_BEAN_FILTER();
    this.bean_filter_selection.ARCHIVED = this.GET_BEAN_FILTER();
    this.bean_filter_selection.FROZEN = this.GET_BEAN_FILTER();

    this.bean_sort.OPEN = {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    } as IBeanPageSort;
    this.bean_sort.ARCHIVED = {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    } as IBeanPageSort;
    this.bean_sort.FROZEN = {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    } as IBeanPageSort;

    this.bean_sort_selection.OPEN = {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    } as IBeanPageSort;
    this.bean_sort_selection.ARCHIVED = {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    } as IBeanPageSort;
    this.bean_sort_selection.FROZEN = {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    } as IBeanPageSort;

    // Left blank since we initialized preparation_sort earlier in one step

    this.green_bean_sort.OPEN = {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    } as IBeanPageSort;
    this.green_bean_sort.ARCHIVED = {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    } as IBeanPageSort;

    this.brew_sort.OPEN = {
      sort_after: BREW_SORT_AFTER.BREW_DATE,
      sort_order: BREW_SORT_ORDER.DESCENDING,
    } as IBrewPageSort;
    this.brew_sort.ARCHIVED = {
      sort_after: BREW_SORT_AFTER.BREW_DATE,
      sort_order: BREW_SORT_ORDER.DESCENDING,
    } as IBrewPageSort;

    this.welcome_page_showed = false;
    this.wake_lock = false;
    this.image_quality = 100;

    this.scale_id = '';
    this.scale_type = null;
    this.bluetooth_scale_stay_connected = false;
    this.bluetooth_scale_tare_on_brew = true;
    this.bluetooth_scale_tare_on_start_timer = true;
    this.bluetooth_scale_stop_timer_on_brew = true;
    this.bluetooth_scale_reset_timer_on_brew = true;
    this.bluetooth_scale_maximize_on_start_timer = true;
    this.bluetooth_ignore_negative_values = false;
    this.bluetooth_ignore_anomaly_values = false;
    this.bluetooth_command_delay = 50;
    this.acaia_heartbeat_command_delay = 1000;
    this.bluetooth_scale_espresso_stop_on_no_weight_change = false;
    this.bluetooth_scale_espresso_stop_on_no_weight_change_min_flow = 0.1;
    this.bluetooth_scale_listening_threshold_start = 0.1;
    this.bluetooth_scale_listening_threshold_active = false;
    this.bluetooth_scale_ignore_weight_button_active = false;
    this.bluetooth_scale_first_drip_threshold = 0.1;
    this.bluetooth_scale_espresso_just_one_cup = false;
    this.bluetooth_scale_acaia_connection_mode = 'V3';

    this.maximize_hide_value_cards_on_maximize_screen = false;

    this.pressure_id = '';
    this.pressure_type = null;
    this.pressure_threshold_active = false;
    this.pressure_threshold_bar = 0.5;
    this.pressure_stay_connected = false;
    this.pressure_threshold_stop_shot_active = false;
    this.pressure_threshold_stop_shot_bar = 0.1;

    this.temperature_id = '';
    this.temperature_type = null;
    this.temperature_threshold_active = false;
    this.temperature_threshold_temp = 92;
    this.temperature_stay_connected = false;

    this.refractometer_id = '';
    this.refractometer_type = null;
    this.refractometer_test_type = TEST_TYPE_ENUM.SINGLE;
    this.refractometer_auto_test = false;
    this.refractometer_test_number = 4;
    this.refractometer_stay_connected = false;
    this.known_bluetooth_devices = [];

    this.currency = 'EUR';
    this.brew_milliseconds_leading_digits = 3;
    this.best_brew = false;

    this.visualizer_active = false;
    this.visualizer_url = 'https://visualizer.coffee/';
    this.visualizer_server = VISUALIZER_SERVER_ENUM.VISUALIZER;
    this.visualizer_username = '';
    this.visualizer_password = '';
    this.visualizer_upload_automatic = false;

    this.brew_by_weight_webhook = newWebhook();

    this.ai_provider = AI_PROVIDER_ENUM.NO_PROVIDER;
    this.cloud_ai_api_key = '';
    this.cloud_ai_model = '';
    this.cloud_ai_prompt_appendix = '';
    this.cloud_ai_base_url = '';

    this.show_backup_issues = true;

    this.text_to_speech_active = false;
    this.text_to_speech_rate = 1;
    this.text_to_speech_pitch = 1;
    this.text_to_speech_interval_rate = 500;
    this.text_to_speech_weight = true;
    this.text_to_speech_whole_grams = false;
    this.text_to_speech_brew_time = true;
    this.text_to_speech_brew_time_interval = 5;
    this.text_to_speech_brew_start_end = true;

    this.haptic_feedback_active = false;
    this.haptic_feedback_brew_started = false;
    this.haptic_feedback_brew_stopped = false;
    this.haptic_feedback_tare = false;

    this.brew_timer_show_hours = true;
    this.brew_timer_show_minutes = true;

    this.bluetooth_devices_show_connection_messages = true;
    this.bluetooth_log = false;

    this.brew_display_image_type = BREW_DISPLAY_IMAGE_TYPE.PREPARATION;
    this.theme_mode = THEME_MODE_ENUM.LIGHT;
    this.black_and_white = false;
    this.reduce_motion = false;

    this.graph_colors = JSON.parse(JSON.stringify(DEFAULT_GRAPH_COLORS));
  }

  public initializeByObject(settingsObj: ISettings): void {
    Object.assign(this, settingsObj);
    this.known_bluetooth_devices = storedKnownDevices(settingsObj);
    this.bluetooth_log = storedBluetoothLog(settingsObj);
    this.black_and_white = settingsObj.black_and_white === true;
    this.bean_pack_suggestions_declined = storedTexts(
      settingsObj.bean_pack_suggestions_declined,
    );
    this.accessory_suggestions_declined = storedTexts(
      settingsObj.accessory_suggestions_declined,
    );
    // Backups leave the address empty (SETTINGS_SECRET_PATHS); the uploads
    // need one, so a device without its own gets the default server again.
    if (!this.visualizer_url) {
      this.visualizer_url = 'https://visualizer.coffee/';
    }
    // Settings stored without a mode are from a version before it could be
    // chosen: they keep the routine their scales connect with, only a new
    // installation starts with the open protocol.
    if (!settingsObj.bluetooth_scale_acaia_connection_mode) {
      this.bluetooth_scale_acaia_connection_mode = 'V2';
    }
    // Safety check if graph_colors is missing (e.g. old backup)
    if (!this.graph_colors) {
      this.graph_colors = JSON.parse(JSON.stringify(DEFAULT_GRAPH_COLORS));
    }

    if (!this.graph_colors.waterDispensed) {
      this.graph_colors.waterDispensed = JSON.parse(
        JSON.stringify(DEFAULT_GRAPH_COLORS.waterDispensed),
      );
    }

    if (!this.graph_colors.waterDispensedFlowSecond) {
      this.graph_colors.waterDispensedFlowSecond = JSON.parse(
        JSON.stringify(DEFAULT_GRAPH_COLORS.waterDispensedFlowSecond),
      );
    }

    if (!this.graph_colors.customTrace) {
      this.graph_colors.customTrace = JSON.parse(
        JSON.stringify(DEFAULT_GRAPH_COLORS.customTrace),
      );
    }
    replaceFormerDefaults(this.graph_colors);
    // We need to reassign brew order here, else the class would be dismissed.

    this.manage_parameters = new ManageBrewParameter();
    Object.assign(this.manage_parameters, settingsObj.manage_parameters);

    this.brew_order = new OrderBrewParameter();
    Object.assign(this.brew_order, settingsObj.brew_order);

    this.default_last_coffee_parameters = new DefaultBrewParameter();
    Object.assign(
      this.default_last_coffee_parameters,
      settingsObj.default_last_coffee_parameters,
    );

    this.visible_list_view_parameters = withNewerOn(
      this.visible_list_view_parameters,
      'mill_feed',
    );

    this.repeat_coffee_parameters = new RepeatBrewParameter();
    Object.assign(
      this.repeat_coffee_parameters,
      settingsObj.repeat_coffee_parameters,
    );

    this.bean_manage_parameters = new BeanManageParameter();
    Object.assign(
      this.bean_manage_parameters,
      settingsObj.bean_manage_parameters,
    );

    this.bean_visible_list_view_parameters = new BeanListViewParameter();
    Object.assign(
      this.bean_visible_list_view_parameters,
      settingsObj.bean_visible_list_view_parameters,
    );

    // Starting from a fresh instance keeps defaults for statistics settings
    // that did not exist yet when the stored settings were written.
    this.statistics = new StatisticsSettings();
    Object.assign(this.statistics, settingsObj.statistics);
    if (this.statistics.show_archived_preparations === undefined) {
      this.statistics.show_archived_preparations = true;
    }
    if (this.statistics.show_archived_mills === undefined) {
      this.statistics.show_archived_mills = true;
    }
    // Roasting machines followed the setting of the grinders before they had
    // their own: nobody sees their archive change.
    if (typeof settingsObj.show_archived_roasting_machines !== 'boolean') {
      this.show_archived_roasting_machines = this.show_archived_mills !== false;
    }

    this.user = Settings.normalizeUserProfile(settingsObj.user);

    if (settingsObj.ai_provider !== undefined) {
      this.ai_provider = settingsObj.ai_provider;
    } else if ((settingsObj as any).cloud_ai_provider !== undefined) {
      this.ai_provider = (settingsObj as any).cloud_ai_provider;
    } else {
      this.ai_provider = AI_PROVIDER_ENUM.NO_PROVIDER;
    }
    if (settingsObj.cloud_ai_api_key === undefined) {
      this.cloud_ai_api_key = '';
    } else {
      this.cloud_ai_api_key = settingsObj.cloud_ai_api_key;
    }
    if (settingsObj.cloud_ai_model === undefined) {
      this.cloud_ai_model = '';
    } else {
      this.cloud_ai_model = settingsObj.cloud_ai_model;
    }
    if (settingsObj.cloud_ai_prompt_appendix === undefined) {
      this.cloud_ai_prompt_appendix = '';
    } else {
      this.cloud_ai_prompt_appendix = settingsObj.cloud_ai_prompt_appendix;
    }
    if (settingsObj.cloud_ai_base_url === undefined) {
      this.cloud_ai_base_url = '';
    } else {
      this.cloud_ai_base_url = settingsObj.cloud_ai_base_url;
    }

    // Field does not exist in any previously-released settings version —
    // initialize with safe defaults for users upgrading from an older build.
    if (!settingsObj.brew_by_weight_webhook) {
      this.brew_by_weight_webhook = newWebhook();
    } else {
      if (this.brew_by_weight_webhook.defaultTargetWeight === undefined) {
        this.brew_by_weight_webhook.defaultTargetWeight = 0;
      }
      if (this.brew_by_weight_webhook.predictiveMode === undefined) {
        this.brew_by_weight_webhook.predictiveMode = false;
      }
      if (this.brew_by_weight_webhook.learnedLagTime === undefined) {
        this.brew_by_weight_webhook.learnedLagTime =
          newWebhook().learnedLagTime;
      }
    }
  }

  /**
   * Always builds a new profile object, so the settings never share it with
   * the stored raw data.
   *
   * Stored settings without a profile come from existing installations that
   * already use the app fully, so they get the advanced mode. The app chose
   * that mode for them, so the note about it is still to be shown.
   */
  private static normalizeUserProfile(_user: unknown): IUserProfile {
    const user = (Settings.isPlainObject(_user) ? _user : {}) as Partial<
      Record<keyof IUserProfile, unknown>
    >;
    const modeChosen = Settings.hasExperienceMode(_user);
    return {
      experience_mode: modeChosen
        ? (user.experience_mode as EXPERIENCE_MODE_ENUM)
        : EXPERIENCE_MODE_ENUM.ADVANCED,
      nickname: typeof user.nickname === 'string' ? user.nickname : '',
      whats_new_seen:
        typeof user.whats_new_seen === 'string' ? user.whats_new_seen : '',
      mode_hint_pending: modeChosen ? user.mode_hint_pending === true : true,
    };
  }

  /**
   * Whether the given stored profile holds a known experience mode, i.e. a
   * mode that was chosen for this data before and has to be kept.
   */
  public static hasExperienceMode(_user: unknown): boolean {
    if (!Settings.isPlainObject(_user)) {
      return false;
    }
    const knownModes: unknown[] = Object.values(EXPERIENCE_MODE_ENUM);
    return knownModes.includes(_user.experience_mode);
  }

  private static isPlainObject(
    _value: unknown,
  ): _value is Record<string, unknown> {
    return (
      typeof _value === 'object' && _value !== null && !Array.isArray(_value)
    );
  }

  public resetBeanFilter() {
    this.bean_filter = {
      OPEN: {} as IBeanPageFilter,
      ARCHIVED: {} as IBeanPageFilter,
      FROZEN: {} as IBeanPageFilter,
    };
    this.bean_filter_selection = {
      OPEN: {} as IBeanPageFilter,
      ARCHIVED: {} as IBeanPageFilter,
      FROZEN: {} as IBeanPageFilter,
    };

    this.bean_filter.OPEN = this.GET_BEAN_FILTER();
    this.bean_filter.ARCHIVED = this.GET_BEAN_FILTER();
    this.bean_filter.FROZEN = this.GET_BEAN_FILTER();

    this.bean_filter_selection.OPEN = this.GET_BEAN_FILTER();
    this.bean_filter_selection.ARCHIVED = this.GET_BEAN_FILTER();
    this.bean_filter_selection.FROZEN = this.GET_BEAN_FILTER();
  }

  public resetBrewFilter() {
    this.brew_filter = {
      OPEN: {} as IBrewPageFilter,
      ARCHIVED: {} as IBrewPageFilter,
    };
    this.brew_filter.OPEN = this.GET_BREW_FILTER();
    this.brew_filter.ARCHIVED = this.GET_BREW_FILTER();
  }

  public resetFilter() {
    this.resetBrewFilter();
    this.resetBeanFilter();
  }

  public resetBrewSort() {
    this.brew_sort = {
      OPEN: {} as IBrewPageSort,
      ARCHIVED: {} as IBrewPageSort,
    };
    this.brew_sort.OPEN = {
      sort_after: BREW_SORT_AFTER.BREW_DATE,
      sort_order: BREW_SORT_ORDER.DESCENDING,
    } as IBrewPageSort;
    this.brew_sort.ARCHIVED = {
      sort_after: BREW_SORT_AFTER.BREW_DATE,
      sort_order: BREW_SORT_ORDER.DESCENDING,
    } as IBrewPageSort;
  }
  public resetBeanSort() {
    this.bean_sort = {
      OPEN: {} as IBeanPageSort,
      ARCHIVED: {} as IBeanPageSort,
      FROZEN: {} as IBeanPageSort,
    };

    this.bean_sort_selection = {
      OPEN: {} as IBeanPageSort,
      ARCHIVED: {} as IBeanPageSort,
      FROZEN: {} as IBeanPageSort,
    };

    this.bean_sort.OPEN = {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    } as IBeanPageSort;
    this.bean_sort.ARCHIVED = {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    } as IBeanPageSort;
    this.bean_sort.FROZEN = {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    } as IBeanPageSort;

    this.bean_sort_selection.OPEN = {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    } as IBeanPageSort;
    this.bean_sort_selection.ARCHIVED = {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    } as IBeanPageSort;
    this.bean_sort_selection.FROZEN = {
      sort_after: BEAN_SORT_AFTER.UNKOWN,
      sort_order: BEAN_SORT_ORDER.UNKOWN,
    } as IBeanPageSort;
  }
}
