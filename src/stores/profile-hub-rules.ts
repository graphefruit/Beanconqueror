import { BluetoothTypes } from '../classes/devices/types';
import { PREPARATION_TYPES } from '../enums/preparations/preparationTypes';
import { STARTUP_VIEW_ENUM } from '../enums/settings/startupView';
import { THEME_MODE_ENUM } from '../enums/settings/themeMode';
import { ISettings } from '../interfaces/settings/iSettings';
import { pluralKey } from './core/plural-key';
import { DeepReadonly } from './core/read-only';
import { isCloudAiProvider } from './settings/ai-provider-rules';
import { DevicesOverview } from './settings/device-rules';
import { calendarDaysSince } from './settings/import-sheet-rules';
import { SettingsGroup } from './settings/settings-registry';
import { SettingsPatch } from './settings/settings-rules';

/** A translation key and its parameters. */
export interface StatePart {
  key: string;
  params?: Readonly<Record<string, string | number>>;
}

/** The line for a count of entries. */
export type CountLine = StatePart & { params: { count: number } };

/**
 * The state of a hub row as a sentence, its parts joined by " · ", e.g.
 * "Acaia Pearl S connected · 2 machines".
 */
export type StateLine = readonly StatePart[];

/** An entry that opens a page; title and description are translation keys. */
export interface HubEntry {
  link: string;
  icon: string;
  title: string;
  description: string;
}

/** The sections the profile hub lists only while they are switched on. */
export type SectionField =
  'show_roasting_section' | 'show_water_section' | 'show_graph_section';

type SettingsView = DeepReadonly<ISettings>;

/** The settings groups in the order of the hub, everyday ones first. */
export const HUB_GROUPS: readonly SettingsGroup[] = [
  'geraete',
  'bruehen',
  'bohnen',
  'daten',
  'allgemein',
  'darstellung',
  'datenschutz',
  'info',
];

export const GROUP_ICONS: Readonly<Record<SettingsGroup, string>> = {
  geraete: 'bluetooth-outline',
  bruehen: 'beanconqueror-brew',
  bohnen: 'beanconqueror-bean',
  daten: 'save-outline',
  allgemein: 'options-outline',
  darstellung: 'contrast-outline',
  datenschutz: 'shield-checkmark-outline',
  info: 'information-circle-outline',
};

export function isSettingsGroup(value: unknown): value is SettingsGroup {
  return HUB_GROUPS.includes(value as SettingsGroup);
}

/** The languages of the app and their names, in the order of the choice. */
export const LANGUAGES: readonly { code: string; key: string }[] = [
  { code: 'de', key: 'PAGE_SETTINGS_LANGUAGE_GERMAN' },
  { code: 'en', key: 'PAGE_SETTINGS_LANGUAGE_ENGLISH' },
  { code: 'it', key: 'PAGE_SETTINGS_LANGUAGE_ITALIAN' },
  { code: 'es', key: 'PAGE_SETTINGS_LANGUAGE_SPANISH' },
  { code: 'tr', key: 'PAGE_SETTINGS_LANGUAGE_TURKISH' },
  { code: 'zh', key: 'PAGE_SETTINGS_LANGUAGE_CHINESE' },
  { code: 'zh_TW', key: 'PAGE_SETTINGS_LANGUAGE_CHINESE_TRADITIONAL' },
  { code: 'fr', key: 'PAGE_SETTINGS_LANGUAGE_FRANCE' },
  { code: 'id', key: 'PAGE_SETTINGS_LANGUAGE_INDONESIA' },
  { code: 'pl', key: 'PAGE_SETTINGS_LANGUAGE_POLISH' },
  { code: 'nl', key: 'PAGE_SETTINGS_LANGUAGE_DUTCH' },
  { code: 'no', key: 'PAGE_SETTINGS_LANGUAGE_NORWEGIAN' },
  { code: 'pt', key: 'PAGE_SETTINGS_LANGUAGE_PORTUGUESE' },
  { code: 'el', key: 'PAGE_SETTINGS_LANGUAGE_GREEK' },
  { code: 'cs', key: 'PAGE_SETTINGS_LANGUAGE_CZECH' },
  { code: 'ja', key: 'PAGE_SETTINGS_LANGUAGE_JAPANESE' },
];

const START_KEYS: Readonly<Record<STARTUP_VIEW_ENUM, string>> = {
  [STARTUP_VIEW_ENUM.HOME_PAGE]: 'PROFILE_HUB.START_HOME',
  [STARTUP_VIEW_ENUM.BREW_PAGE]: 'PROFILE_HUB.START_BREWS',
  [STARTUP_VIEW_ENUM.ADD_BREW]: 'PROFILE_HUB.START_ADD_BREW',
  [STARTUP_VIEW_ENUM.BEANS_PAGE]: 'PROFILE_HUB.START_BEANS',
  [STARTUP_VIEW_ENUM.SANREMO_YOU]: 'PROFILE_HUB.START_SANREMO_YOU',
};

const THEME_KEYS: Readonly<Record<THEME_MODE_ENUM, string>> = {
  [THEME_MODE_ENUM.LIGHT]: 'PAGE_SETTINGS_THEME_MODE_LIGHT',
  [THEME_MODE_ENUM.DARK]: 'PAGE_SETTINGS_THEME_MODE_DARK',
  [THEME_MODE_ENUM.DEVICE]: 'PAGE_SETTINGS_THEME_MODE_DEVICE',
};

function plural(prefix: string, count: number, language: string): CountLine {
  return { key: pluralKey(prefix, count, language), params: { count } };
}

/**
 * The line for the active (not archived) entries of a section, or none when
 * there are none: the entry then says so itself.
 */
export function countLine(
  prefix: string,
  entries: readonly { readonly finished: boolean }[],
  language: string,
): CountLine | undefined {
  const count = entries.filter((entry) => entry.finished === false).length;
  return count === 0 ? undefined : plural(`${prefix}_COUNT`, count, language);
}

/** The fields a brew and a bean record, for every method and the beans. */
export const FIELDS: HubEntry = {
  link: '/home/profile/fields',
  icon: 'list-outline',
  title: 'FIELDS_TITLE',
  description: 'PROFILE_HUB.FIELDS_DESCRIPTION',
};

export const BARISTA_MODE: HubEntry = {
  link: '/baristamode',
  icon: 'beanconqueror-preparation-sanremo-you',
  title: 'NAV_BARISTAMODE_SECTION',
  description: 'PROFILE_BARISTA_MODE_DESCRIPTION',
};

/**
 * The barista mode is listed while an active Sanremo YOU method exists; the
 * hub is the only way to it.
 */
export function baristaModeEntry(
  preparations: readonly {
    readonly finished: boolean;
    readonly type: PREPARATION_TYPES;
  }[],
): HubEntry | undefined {
  return preparations.some(
    (preparation) =>
      preparation.finished === false &&
      preparation.type === PREPARATION_TYPES.SANREMO_YOU,
  )
    ? BARISTA_MODE
    : undefined;
}

const ROASTING: readonly HubEntry[] = [
  {
    link: '/roasting-section/dashboard',
    icon: 'beanconqueror-bean',
    title: 'PROFILE_HUB.GREEN_BEANS',
    description: 'PROFILE_HUB.GREEN_BEANS_DESCRIPTION',
  },
  {
    link: '/roasting-section/roasting-machine',
    icon: 'beanconqueror-coffee-roaster',
    title: 'NAV_ROASTING_MACHINE',
    description: 'PROFILE_HUB.ROASTING_MACHINES_DESCRIPTION',
  },
];

/** Green beans and roasting machines, while roasting is switched on. */
export function roastingEntries(
  settings: Pick<SettingsView, 'show_roasting_section'>,
): readonly HubEntry[] {
  return settings.show_roasting_section ? ROASTING : [];
}

const STATISTICS: HubEntry = {
  link: '/home/profile/statistic',
  icon: 'stats-chart-outline',
  title: 'NAV_STATISTICS',
  description: 'PROFILE_STATISTICS_DESCRIPTION',
};

const CALCULATIONS: HubEntry = {
  link: '/helper',
  icon: 'calculator-outline',
  title: 'NAV_HELPER',
  description: 'PROFILE_CALCULATIONS_DESCRIPTION',
};

const GRAPHS: HubEntry = {
  link: '/home/profile/graph',
  icon: 'beanconqueror-graph',
  title: 'NAV_GRAPH_SECTION',
  description: 'PROFILE_GRAPHS_DESCRIPTION',
};

/** Statistics and calculations, and the reference graphs while switched on. */
export function insightEntries(
  settings: Pick<SettingsView, 'show_graph_section'>,
): readonly HubEntry[] {
  return settings.show_graph_section
    ? [STATISTICS, CALCULATIONS, GRAPHS]
    : [STATISTICS, CALCULATIONS];
}

/**
 * Switching a section. With the water section on, brews record their water,
 * so the general brew parameters take the water field along.
 */
export function sectionSwitch(field: SectionField, on: boolean): SettingsPatch {
  return field === 'show_water_section' && on
    ? { [field]: on, manage_parameters: { water: true } }
    : { [field]: on };
}

/** Devices: the scale and how many methods are linked to a machine. */
export function devicesState(
  overview: Pick<DevicesOverview, 'bluetooth' | 'machines'>,
  language: string,
): StateLine {
  const scale = overview.bluetooth.find(
    (row) => row.kind === BluetoothTypes.SCALE,
  );
  const scalePart: StatePart =
    scale === undefined || scale.connection === 'none'
      ? { key: 'PROFILE_HUB.NO_SCALE' }
      : {
          key:
            scale.connection === 'connected'
              ? 'PROFILE_HUB.SCALE_CONNECTED'
              : 'PROFILE_HUB.SCALE_SAVED',
          params: { name: scale.name },
        };
  const machines = overview.machines.length;
  return machines === 0
    ? [scalePart]
    : [scalePart, plural('PROFILE_HUB.MACHINES', machines, language)];
}

function ratingPart(max: number): StatePart {
  return { key: 'PROFILE_HUB.RATING_UP_TO', params: { max } };
}

/** Brewing: the rating scale and automatic saving. */
export function brewingState(
  settings: Pick<
    SettingsView,
    | 'brew_rating'
    | 'brew_save_automatic_active'
    | 'brew_save_automatic_active_delay'
  >,
): StateLine {
  return [
    ratingPart(settings.brew_rating),
    settings.brew_save_automatic_active
      ? {
          key: 'PROFILE_HUB.AUTOSAVE_AFTER',
          params: { seconds: settings.brew_save_automatic_active_delay },
        }
      : { key: 'PROFILE_HUB.AUTOSAVE_OFF' },
  ];
}

/** Beans: the currency and the rating scale. */
export function beansState(
  settings: Pick<SettingsView, 'currency' | 'bean_rating'>,
): StateLine {
  return [
    { key: 'PROFILE_HUB.CURRENCY', params: { currency: settings.currency } },
    ratingPart(settings.bean_rating),
  ];
}

/**
 * Data: when the app last saved its automatic backup (time of change of the
 * file, undefined when there is none), in whole days before `now`.
 */
export function backupState(
  backupAt: number | undefined,
  now: number,
  language: string,
): StateLine {
  if (backupAt === undefined) {
    return [{ key: 'PROFILE_HUB.BACKUP_NONE' }];
  }
  const days = calendarDaysSince(backupAt, now);
  if (days <= 1) {
    return [
      {
        key:
          days === 0
            ? 'PROFILE_HUB.BACKUP_TODAY'
            : 'PROFILE_HUB.BACKUP_YESTERDAY',
      },
    ];
  }
  return [plural('PROFILE_HUB.BACKUP_DAYS', days, language)];
}

/** General: the language and the screen the app starts with. */
export function generalState(
  settings: Pick<SettingsView, 'language' | 'startup_view'>,
): StateLine {
  const language = LANGUAGES.find((entry) => entry.code === settings.language);
  const start = START_KEYS[settings.startup_view];
  return [
    ...(language ? [{ key: language.key }] : []),
    ...(start ? [{ key: start }] : []),
  ];
}

/** Appearance: the theme, and the announcements while they are on. */
export function appearanceState(
  settings: Pick<SettingsView, 'theme_mode' | 'text_to_speech_active'>,
  speechAvailable: boolean,
): StateLine {
  const theme = THEME_KEYS[settings.theme_mode] ?? THEME_KEYS.DEVICE;
  return speechAvailable && settings.text_to_speech_active
    ? [{ key: theme }, { key: 'PROFILE_HUB.SPEECH_ON' }]
    : [{ key: theme }];
}

/**
 * Privacy: what leaves the device. The names are those of the services, the
 * same in every language.
 */
export function privacyState(
  settings: Pick<
    SettingsView,
    | 'matomo_analytics'
    | 'visualizer_active'
    | 'ai_provider'
    | 'brew_by_weight_webhook'
  >,
): StateLine {
  const sends = [
    settings.matomo_analytics === true ? 'Matomo' : '',
    settings.visualizer_active ? 'Visualizer' : '',
    isCloudAiProvider(settings.ai_provider) ? 'AI' : '',
    settings.brew_by_weight_webhook.active ? 'Webhook' : '',
  ].filter(Boolean);
  return sends.length === 0
    ? [{ key: 'PROFILE_HUB.SENDS_NOTHING' }]
    : [{ key: 'PROFILE_HUB.SENDS', params: { names: sends.join(', ') } }];
}

/** Info: whether the Bluetooth log is switched on. */
export function infoState(
  settings: Pick<SettingsView, 'bluetooth_log'>,
): StateLine {
  return [
    {
      key: settings.bluetooth_log
        ? 'PROFILE_HUB.BLUETOOTH_LOG_ON'
        : 'PROFILE_HUB.BLUETOOTH_LOG_OFF',
    },
  ];
}
