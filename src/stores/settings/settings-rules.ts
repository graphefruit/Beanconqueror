import { BluetoothTypes } from '../../classes/devices/types';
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
import { isStoredObject } from '../core/stored-entry-fields';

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
 * What a new brew takes over on a new installation: the last brew, but not
 * what was measured in it, and no rating and note when a brew is repeated.
 * Never defaults of the classes: a preparation has the same switches, so each
 * new one would bring them to an existing installation.
 */
const NEW_INSTALL_PREFILL: SettingsPatch = {
  manage_parameters: { set_last_coffee_brew: true },
  default_last_coffee_parameters: {
    brew_time: false,
    coffee_blooming_time: false,
    coffee_first_drip_time: false,
    brew_beverage_quantity: false,
  },
  repeat_coffee_parameters: { rating: false, note: false },
};

/**
 * What the cards of brews and beans leave to "Detailed" on a new installation,
 * so standard keeps within its six values, and the bean card tells for what the
 * bean is roasted. Never defaults of the classes, which fill in what an old
 * backup leaves out: of the bean card each value, of the brew card only the
 * whole set where it is missing.
 */
const NEW_INSTALL_CARDS: SettingsPatch = {
  visible_list_view_parameters: {
    mill: false,
    tds: false,
    coffee_first_drip_time: false,
    pressure_profile: false,
  },
  bean_visible_list_view_parameters: {
    cost: false,
    beanMix: false,
    roast: false,
    roast_range: true,
  },
};

/**
 * What a new installation stores at its first start beyond the defaults of
 * `Settings`; not when only the settings went missing. The order of the
 * brew fields has to be stored then: without it, a new installation could
 * not be told from one that was never sorted. The sync knows a new device by
 * `new Settings()` with these values, when it binds it to an account.
 */
export function newInstallationSettings(): SettingsPatch {
  return {
    ...NEW_INSTALL_SETTINGS,
    ...NEW_INSTALL_PREFILL,
    ...NEW_INSTALL_CARDS,
    brew_order: newInstallBrewOrder(),
  };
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
      return 'claude-haiku-5-5';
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

/** Never in the barista mode, which does not use it. */
function isWebhookOn(
  webhook: Pick<BrewByWeightWebhookConfig, 'active'> | undefined,
  baristaMode: boolean,
): boolean {
  return webhook?.active === true && !baristaMode;
}

/**
 * The weight at which the webhook stops a brew: the weight the brew was
 * given, else the default target weight; 0 when it does not stop it.
 */
export function webhookTarget(brew: {
  readonly webhook:
    | Pick<BrewByWeightWebhookConfig, 'active' | 'url' | 'defaultTargetWeight'>
    | undefined;
  readonly baristaMode: boolean;
  /** The shot ends at its weight without the webhook, see endsAtWeight(). */
  readonly machineEnds: boolean;
  readonly quantity: number;
}): number {
  const { webhook, baristaMode, machineEnds, quantity } = brew;
  if (
    !isWebhookOn(webhook, baristaMode) ||
    machineEnds ||
    !webhook.url?.trim()
  ) {
    return 0;
  }
  return quantity > 0 ? quantity : webhookDefaultWeight(webhook);
}

/**
 * Whether a finished shot teaches the webhook its lag: only one that it was
 * called in, ahead of the weight, so that the prediction wrote its frames, and
 * no other one did. A script that a Xenia runs at its own weight also changes
 * how the coffee flows on after the call.
 */
export function webhookLearns(shot: {
  readonly webhook:
    Pick<BrewByWeightWebhookConfig, 'active' | 'predictiveMode'> | undefined;
  readonly baristaMode: boolean;
  /** The webhook was called in it; else a machine or a hand has ended it. */
  readonly called: boolean;
  /** The app held a weight for the machine as well, for a stop or for a script. */
  readonly machineHadWeight: boolean;
  readonly frames: number;
}): boolean {
  const { webhook, baristaMode, called, machineHadWeight, frames } = shot;
  return (
    isWebhookOn(webhook, baristaMode) &&
    called &&
    !machineHadWeight &&
    webhook.predictiveMode === true &&
    frames > 0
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

/**
 * Brews with a graph that visualizer.coffee does not have yet. Stored brews
 * may be damaged or lack the custom information.
 */
export function notUploadedToVisualizer<B>(brews: readonly B[]): B[] {
  return brews.filter((brew) => {
    if (!isStoredObject(brew) || !brew.flow_profile) {
      return false;
    }
    const info = brew.customInformation;
    return !(isStoredObject(info) && info.visualizer_id);
  });
}
