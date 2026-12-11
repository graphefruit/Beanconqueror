import { BluetoothTypes } from '../../classes/devices';
import { Settings } from '../../classes/settings/settings';
import { WEBHOOK_LAG } from '../../classes/settings/webhook-lag';
import { DEFAULT_GRAPH_COLORS } from '../../data/defaultGraphColors';
import { AI_PROVIDER_ENUM } from '../../enums/settings/aiProvider';
import { VISUALIZER_SERVER_ENUM } from '../../enums/settings/visualizerServer';
import { IGraphColors } from '../../interfaces/settings/iGraphColors';
import {
  BrewByWeightWebhookConfig,
  ISettings,
} from '../../interfaces/settings/iSettings';
import { newInstallBrewOrder } from '../brews/brew-field-order-rules';
import { DeepReadonly, toPlainData } from '../core/read-only';

/**
 * The language of the settings as stored, an array of one settings entry;
 * read where the settings are not loaded yet. Undefined without one.
 */
export function storedLanguage(stored: unknown): string | undefined {
  const settings: unknown = Array.isArray(stored) ? stored[0] : undefined;
  const language =
    settings && typeof settings === 'object'
      ? (settings as { language?: unknown }).language
      : undefined;
  return typeof language === 'string' && language !== '' ? language : undefined;
}

/** Some fields of `T`; a nested object names only the fields that change. */
export type Patch<T> = {
  [K in keyof T]?: T[K] extends readonly unknown[]
    ? T[K]
    : T[K] extends object
      ? Patch<T[K]>
      : T[K];
};

export type SettingsPatch = Patch<ISettings>;

/**
 * What settings created on a new installation start with beyond the defaults
 * of `Settings`: the display stays on while brewing. Stored settings keep
 * their values, also when a field is missing in them.
 */
export const NEW_INSTALL_SETTINGS: SettingsPatch = { wake_lock: true };

/**
 * What a new installation stores at its first start beyond the defaults of
 * `Settings`; not when only the settings went missing. The order of the
 * brew fields has to be stored then: without it, a new installation could
 * not be told from one that was never sorted. The sync knows a new device by
 * `new Settings()` with these values, when it binds it to an account.
 */
export function newInstallationSettings(): SettingsPatch {
  return { ...NEW_INSTALL_SETTINGS, brew_order: newInstallBrewOrder() };
}

type Fields = Record<string, unknown>;

function isObject(value: unknown): value is Fields {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * `settings` with the fields of `patch`: nested objects are merged, anything
 * else is replaced. What the patch leaves out keeps its object.
 */
export function withPatch<T>(
  settings: DeepReadonly<T>,
  patch: Patch<T>,
): DeepReadonly<T> {
  const result: Fields = { ...(settings as Fields) };
  for (const [key, value] of Object.entries(patch as Fields)) {
    result[key] =
      isObject(value) && isObject(result[key])
        ? withPatch(result[key], value)
        : value;
  }
  return result as DeepReadonly<T>;
}

function mergeInto(target: Fields, patch: Fields): void {
  for (const [key, value] of Object.entries(patch)) {
    if (isObject(value) && isObject(target[key])) {
      mergeInto(target[key], value);
    } else {
      target[key] = toPlainData(value);
    }
  }
}

/**
 * Writes `patch` into `draft` with what follows from it: the brew and bean
 * lists are no longer filtered after the highest rating or the best brew
 * changed or bean freezing was switched, and switching bean freezing also
 * resets the bean sort.
 */
export function applyPatch(draft: ISettings, patch: SettingsPatch): void {
  mergeInto(draft as unknown as Fields, patch);
  const freezing = 'freeze_coffee_beans' in patch;
  if (
    freezing ||
    'brew_rating' in patch ||
    'bean_rating' in patch ||
    'best_brew' in patch
  ) {
    const fresh = resetFilters(draft);
    if (freezing) {
      fresh.resetBeanSort();
      draft.bean_sort = toPlainData(fresh.bean_sort);
      draft.bean_sort_selection = toPlainData(fresh.bean_sort_selection);
    }
  }
}

/** Empties the brew and bean filters of `draft` for its highest ratings. */
export function resetFilters(draft: ISettings): Settings {
  const fresh = new Settings();
  fresh.brew_rating = draft.brew_rating;
  fresh.bean_rating = draft.bean_rating;
  fresh.resetFilter();
  draft.brew_filter = toPlainData(fresh.brew_filter);
  draft.bean_filter = toPlainData(fresh.bean_filter);
  draft.bean_filter_selection = toPlainData(fresh.bean_filter_selection);
  return fresh;
}

/**
 * Settings just imported: rating steps of 1 where the backup has none, and
 * the brew and bean lists not filtered.
 */
export function repairImportedSettings(draft: ISettings): void {
  draft.brew_rating_steps ??= 1;
  draft.bean_rating_steps ??= 1;
  resetFilters(draft);
}

/** Another provider needs its own key, model and address. */
export function aiProviderChange(provider: AI_PROVIDER_ENUM): SettingsPatch {
  return {
    ai_provider: provider,
    cloud_ai_api_key: '',
    cloud_ai_model: '',
    cloud_ai_base_url: '',
  };
}

/** A model name of the provider, as an example in the empty field. */
export function modelPlaceholder(provider: AI_PROVIDER_ENUM): string {
  switch (provider) {
    case AI_PROVIDER_ENUM.OPENAI:
      return 'gpt-4o-mini';
    case AI_PROVIDER_ENUM.GOOGLE:
      return 'gemini-2.0-flash';
    case AI_PROVIDER_ENUM.ANTHROPIC:
      return 'claude-sonnet-4-20250514';
    case AI_PROVIDER_ENUM.MISTRAL:
      return 'mistral-small-latest';
    case AI_PROVIDER_ENUM.OPENROUTER:
      return 'openai/gpt-4o-mini';
    case AI_PROVIDER_ENUM.CUSTOM:
      return 'model-name';
    default:
      return '';
  }
}

const VISUALIZER_URL = 'https://visualizer.coffee/';

/** visualizer.coffee has its address; another server keeps the typed one. */
export function visualizerServerChange(
  server: VISUALIZER_SERVER_ENUM,
  url: string,
): SettingsPatch {
  return {
    visualizer_server: server,
    visualizer_url:
      server === VISUALIZER_SERVER_ENUM.VISUALIZER
        ? VISUALIZER_URL
        : withTrailingSlash(url),
  };
}

/** An empty address is visualizer.coffee; an address ends with a slash. */
export function normalizedVisualizerUrl(url: string): string {
  return withTrailingSlash(url === '' ? VISUALIZER_URL : url);
}

function withTrailingSlash(url: string): string {
  return url.endsWith('/') ? url : url + '/';
}

/**
 * Users routinely omit the scheme when typing a LAN address like
 * "192.168.1.50/relay/0?turn=off", and the request needs an absolute URL.
 * http:// is the default because the webhook targets local smart plugs and
 * relays, which rarely serve https. Undefined when nothing is to be added.
 */
export function webhookUrlWithScheme(
  url: string | undefined,
): string | undefined {
  const trimmed = url?.trim();
  if (!trimmed || trimmed.includes('://')) {
    return undefined;
  }
  return `http://${trimmed}`;
}

export function isPlainHttpUrl(url: string | undefined): boolean {
  return url?.trim().startsWith('http://') ?? false;
}

/**
 * The lag of the webhook's predictive stop as stored; the start value only
 * while none is. Installations before 0.5 s became the start value stored 0,
 * which the stop always used as 0 s, so it stays that.
 */
export function webhookLag(
  webhook: Pick<BrewByWeightWebhookConfig, 'learnedLagTime'> | undefined,
): number {
  const learned = webhook?.learnedLagTime;
  return typeof learned === 'number' && Number.isFinite(learned) && learned >= 0
    ? learned
    : WEBHOOK_LAG;
}

/**
 * The default target weight of the webhook in grams; 0 (off) for anything
 * else. Earlier versions stored the text typed into the field.
 */
export function webhookDefaultWeight(
  webhook: Pick<BrewByWeightWebhookConfig, 'defaultTargetWeight'> | undefined,
): number {
  const stored: unknown = webhook?.defaultTargetWeight;
  const grams =
    typeof stored === 'string' && stored.trim() !== ''
      ? Number(stored.replace(',', '.'))
      : stored;
  return typeof grams === 'number' && Number.isFinite(grams) && grams > 0
    ? grams
    : 0;
}

interface WebhookBrew {
  readonly baristaMode: boolean;
  readonly machineConnected: boolean;
}

/**
 * The webhook is for machines the app cannot stop otherwise: it stays out
 * while the app controls a connected machine, and of the barista mode.
 */
function webhookTakesPart(
  webhook: Pick<BrewByWeightWebhookConfig, 'active'> | undefined,
  brew: WebhookBrew,
): boolean {
  return (
    webhook?.active === true && !brew.baristaMode && !brew.machineConnected
  );
}

/**
 * The weight at which the webhook stops a brew: the weight the brew was
 * given, else the default target weight; 0 when it does not stop it.
 */
export function webhookTarget(
  brew: WebhookBrew & {
    readonly webhook:
      | Pick<
          BrewByWeightWebhookConfig,
          'active' | 'url' | 'defaultTargetWeight'
        >
      | undefined;
    readonly quantity: number;
  },
): number {
  if (!webhookTakesPart(brew.webhook, brew) || !brew.webhook.url?.trim()) {
    return 0;
  }
  return brew.quantity > 0 ? brew.quantity : webhookDefaultWeight(brew.webhook);
}

/**
 * Whether a finished shot teaches the webhook its lag: only a brew whose
 * stop the webhook predicted, i.e. it took part, predictive mode was on and
 * the prediction wrote its frames.
 */
export function webhookLearns(
  shot: WebhookBrew & {
    readonly webhook:
      Pick<BrewByWeightWebhookConfig, 'active' | 'predictiveMode'> | undefined;
    readonly frames: number;
  },
): boolean {
  return (
    webhookTakesPart(shot.webhook, shot) &&
    shot.webhook.predictiveMode === true &&
    shot.frames > 0
  );
}

/** The default colors of one graph; all defaults when none were stored. */
export function graphColorReset(
  colors: DeepReadonly<IGraphColors> | undefined,
  graph: keyof IGraphColors,
): SettingsPatch {
  return {
    graph_colors: toPlainData(
      colors ? { [graph]: DEFAULT_GRAPH_COLORS[graph] } : DEFAULT_GRAPH_COLORS,
    ),
  };
}

/** The settings of a device that is no longer used. */
export function forgottenDevice(type: BluetoothTypes): SettingsPatch {
  switch (type) {
    case BluetoothTypes.SCALE:
      return { scale_id: '', scale_type: null };
    case BluetoothTypes.PRESSURE:
      return { pressure_id: '', pressure_type: null };
    case BluetoothTypes.TEMPERATURE:
      return { temperature_id: '', temperature_type: null };
    case BluetoothTypes.TDS:
      return { refractometer_id: '', refractometer_type: null };
    default:
      return {};
  }
}

/** The switches of the device logs, with the name of their device. */
export const DEVICE_LOGS = [
  {
    id: 'logs.scale',
    field: 'scale_log',
    labelKey: 'PAGE_SETTINGS_TAB_BLUETOOTH_SCALE',
  },
  {
    id: 'logs.pressure',
    field: 'pressure_log',
    labelKey: 'PAGE_SETTINGS_TAB_BLUETOOTH_PRESSURE',
  },
  {
    id: 'logs.temperature',
    field: 'temperature_log',
    labelKey: 'PAGE_SETTINGS_TAB_BLUETOOTH_TEMPERATURE',
  },
  {
    id: 'logs.refractometer',
    field: 'refractometer_log',
    labelKey: 'PAGE_SETTINGS_TAB_BLUETOOTH_REFRACTOMETER',
  },
] as const satisfies readonly {
  /** The id of the setting in the registry, the jump target. */
  id: string;
  field: keyof ISettings;
  labelKey: string;
}[];

/** The names of the devices whose log is switched on. */
export function activeDeviceLogs(
  settings: Pick<
    DeepReadonly<ISettings>,
    (typeof DEVICE_LOGS)[number]['field']
  >,
): string[] {
  return DEVICE_LOGS.filter(({ field }) => settings[field] === true).map(
    ({ labelKey }) => labelKey,
  );
}

/** The device log is written while any device asks for it. */
export function isDeviceLogWanted(settings: DeepReadonly<ISettings>): boolean {
  return activeDeviceLogs(settings).length > 0;
}

/** The value on the knob of a slider, with at most two decimals. */
export function rangePin(value: unknown): string {
  const parsed = parseFloat(value as string);
  return isNaN(parsed) ? '0' : `${+parsed.toFixed(2)}`;
}

/** Brews with a graph that visualizer.coffee does not have yet. */
export function notUploadedToVisualizer<
  B extends {
    readonly flow_profile?: string;
    readonly customInformation?: { readonly visualizer_id?: string };
  },
>(brews: readonly B[]): B[] {
  return brews.filter(
    (brew) => brew.flow_profile && !brew.customInformation.visualizer_id,
  );
}
