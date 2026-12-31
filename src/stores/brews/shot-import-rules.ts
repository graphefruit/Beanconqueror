/**
 * Taking a shot of a machine over into a brew: one way for the
 * Meticulous, the GaggiMate and the Gaggiuino. Each machine's shot becomes a
 * `ShotImport`, which the sheet "Import brew" lists and the form takes over.
 */

import moment from 'moment';

import type { BrewFieldKey } from '../../brew-session/rules/brewFieldLayout';
import { BrewFlow, IBrewTemperatureFlow } from '../../classes/brew/brewFlow';
import { MeticulousDevice } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import { clockText } from '../core/clock-text';
import { languageTag, numberText } from '../core/number-text';

/** The machines a shot is imported from, as `PreparationDeviceType` names them. */
export type ShotSource = 'METICULOUS' | 'GAGGIMATE' | 'GAGGIUINO';

/** A shot as the brew takes it over; what the machine does not know is left out. */
export interface ShotImport {
  readonly source: ShotSource;
  readonly id: number | string;
  /** The start of the shot in unix seconds; 0 when the machine does not say. */
  readonly timestamp: number;
  readonly profile: string;
  readonly profileId?: number | string;
  readonly flow: BrewFlow;
  /** The length of the shot. */
  readonly ms: number;
  readonly firstDripMs?: number;
  /** 0 when neither measured nor set in the profile. */
  readonly beverageQuantity: number;
  readonly temperature?: number;
  readonly grindSize?: string;
  readonly grindWeight?: number;
  readonly notes?: string;
  /** Already on the scale of the app. */
  readonly rating?: number;
  readonly beanName?: string;
}

/** The weight a machine measured last; 0 without one. */
function lastWeight(_flow: BrewFlow): number {
  const weight = _flow?.weight ?? [];
  return Number(weight[weight.length - 1]?.actual_weight) || 0;
}

/**
 * The beverage quantity of a shot: what the machine measured last, only
 * without a measurement the stop weight of its profile (the Gaggiuino stored
 * the stop weight before, also when the scale measured more).
 */
export function importedBeverageQuantity(
  _flow: BrewFlow,
  _stopWeight: number | undefined,
): number {
  const measured = lastWeight(_flow);
  if (measured > 0) {
    return measured;
  }
  return Number(_stopWeight) > 0 ? Number(_stopWeight) : 0;
}

/**
 * The unix time a brew is saved with: the one that was set, else the start of
 * its timer; undefined takes the time of saving. An imported shot keeps its
 * time, also when the field "Time of the brew" is off.
 */
export function savedBrewUnix(_brew: {
  readonly fieldShown: boolean;
  readonly imported: boolean;
  /** The time that was chosen or imported, ISO; empty for none. */
  readonly custom: string;
  /** When its timer was started, in milliseconds since 1970. */
  readonly startedAt?: number;
}): number | undefined {
  if (!_brew.custom || !(_brew.fieldShown || _brew.imported)) {
    return _brew.startedAt === undefined
      ? undefined
      : Math.floor(_brew.startedAt / 1000);
  }
  const unix = moment(_brew.custom).unix();
  return Number.isFinite(unix) ? unix : undefined;
}

interface StoredDeviceBrew {
  readonly preparationDeviceBrew?: {
    readonly type?: string;
    readonly params?: unknown;
  };
}

/**
 * Whether a brew holds this shot of this machine already. Machines give their
 * ids anew after a reset, so a known start time has to match as well.
 */
export function importedBefore(
  _brews: readonly StoredDeviceBrew[],
  _source: ShotSource,
  _id: number | string,
  _timestamp: number,
): boolean {
  return _brews.some((_brew) => {
    const device = _brew.preparationDeviceBrew;
    const params = device?.params as
      { shotId?: number | string; shotTimestamp?: number } | undefined;
    if (device?.type !== _source || params?.shotId === undefined) {
      return false;
    }
    if (String(params.shotId) !== String(_id)) {
      return false;
    }
    return !_timestamp || !params.shotTimestamp
      ? true
      : params.shotTimestamp === _timestamp;
  });
}

/** "00:00:31.250" of a point of the flow in milliseconds. */
export function flowMs(_timestamp: string): number {
  const [hours, minutes, seconds] = String(_timestamp ?? '').split(':');
  const ms =
    ((Number(hours) || 0) * 3600 +
      (Number(minutes) || 0) * 60 +
      (Number(seconds) || 0)) *
    1000;
  return Math.round(ms);
}

/** When the weight first reached the threshold of the first drip. */
export function firstDripMs(
  _flow: BrewFlow,
  _threshold: number,
): number | undefined {
  const drip = (_flow?.weight ?? []).find(
    (_point) =>
      Number(_point.actual_weight) > 0 &&
      Number(_point.actual_weight) >= _threshold,
  );
  return drip ? flowMs(drip.timestamp) : undefined;
}

/** The end of the flow, the length of shots that do not say it. */
function flowEndMs(_flow: BrewFlow): number {
  const weight = _flow?.weight ?? [];
  return weight.length ? flowMs(weight[weight.length - 1].timestamp) : 0;
}

/**
 * The 1–5 stars of the GaggiMate on the rating of the app (-1 to max, in
 * steps); 0 stars is "not rated" and keeps the rating of the brew.
 */
export function gaggimateRating(
  _stars: number,
  _max: number,
  _step: number,
): number | undefined {
  if (!(_stars > 0)) {
    return undefined;
  }
  const min = -1;
  const scaled = (Math.min(_stars, 5) / 5) * _max;
  const rating =
    _step > 0
      ? Math.min(
          Math.max(min + Math.round((scaled - min) / _step) * _step, min),
          _max,
        )
      : scaled;
  return parseFloat(rating.toFixed(4));
}

/** What is not set stays out of the import. */
function given(_text: string | number | undefined): string | undefined {
  const text = String(_text ?? '').trim();
  return text === '' ? undefined : text;
}

function positive(_value: string | number | undefined): number | undefined {
  const value = Number(_value);
  return value > 0 ? value : undefined;
}

interface GaggiuinoShot {
  readonly id: number;
  readonly timestamp: number;
  readonly brewFlow: BrewFlow;
  readonly rawData: {
    readonly id: number;
    readonly profile: {
      readonly id?: number;
      readonly name?: string;
      readonly waterTemperature?: number;
      readonly globalStopConditions?: { readonly weight?: number };
    };
  };
}

export function gaggiuinoShotImport(
  _shot: GaggiuinoShot,
  _threshold: number,
): ShotImport {
  const profile = _shot.rawData?.profile ?? {};
  return {
    source: 'GAGGIUINO',
    id: _shot.rawData?.id ?? _shot.id,
    timestamp: Number(_shot.timestamp) || 0,
    profile: profile.name ?? '',
    profileId: profile.id,
    flow: _shot.brewFlow,
    ms: flowEndMs(_shot.brewFlow),
    firstDripMs: firstDripMs(_shot.brewFlow, _threshold),
    beverageQuantity: importedBeverageQuantity(
      _shot.brewFlow,
      profile.globalStopConditions?.weight,
    ),
    temperature: positive(profile.waterTemperature),
  };
}

interface MeticulousShot {
  readonly id: string;
  readonly time: number;
  readonly profile?: { readonly name?: string; readonly temperature?: number };
  readonly data: readonly {
    readonly time: number;
    readonly shot: { readonly weight?: number; readonly temperature?: number };
  }[];
}

export function meticulousShotImport(
  _shot: MeticulousShot,
  _threshold: number,
): ShotImport {
  const flow: BrewFlow = MeticulousDevice.returnBrewFlowForShotData(_shot.data);
  // The curve of the Meticulous also has the temperature, unlike its live data.
  const start = moment().startOf('day');
  for (const point of _shot.data ?? []) {
    if (Number.isFinite(point.shot?.temperature)) {
      const temperature: IBrewTemperatureFlow = {
        timestamp: start
          .clone()
          .add(point.time, 'milliseconds')
          .format('HH:mm:ss.SSS'),
        brew_time: (point.time / 1000).toFixed(3),
        actual_temperature: point.shot.temperature,
        old_temperature: 0,
      };
      flow.temperatureFlow.push(temperature);
    }
  }
  const data = _shot.data ?? [];
  return {
    source: 'METICULOUS',
    id: _shot.id,
    timestamp: Number(_shot.time) || 0,
    profile: _shot.profile?.name ?? '',
    flow,
    ms: Math.round(Number(data[data.length - 1]?.time) || 0),
    firstDripMs: firstDripMs(flow, _threshold),
    beverageQuantity: importedBeverageQuantity(flow, undefined),
    temperature: positive(_shot.profile?.temperature),
  };
}

interface GaggimateShot {
  readonly id: number;
  readonly timestamp: number;
  readonly profile: string;
  readonly profileId: string;
  readonly duration: number;
  readonly avgTemp: number;
  readonly targetTemp: number;
  readonly rating: number;
  readonly brewFlow: BrewFlow;
  readonly notes?: {
    readonly grindSetting?: string | number;
    readonly doseIn?: string | number;
    readonly doseOut?: string | number;
    readonly notes?: string;
    readonly beanType?: string;
  };
}

export function gaggimateShotImport(
  _shot: GaggimateShot,
  _options: {
    readonly threshold: number;
    /** "Use target temperature" of the machine page. */
    readonly targetTemperature: boolean;
    readonly maxRating: number;
    readonly step: number;
  },
): ShotImport {
  const notes = _shot.notes ?? {};
  const target = _options.targetTemperature && _shot.targetTemp > 0;
  return {
    source: 'GAGGIMATE',
    id: _shot.id,
    timestamp: Number(_shot.timestamp) || 0,
    profile: _shot.profile ?? '',
    profileId: _shot.profileId,
    flow: _shot.brewFlow,
    ms: Math.round(Number(_shot.duration) || 0),
    firstDripMs: firstDripMs(_shot.brewFlow, _options.threshold),
    beverageQuantity:
      importedBeverageQuantity(_shot.brewFlow, undefined) ||
      (positive(notes.doseOut) ?? 0),
    temperature: target ? _shot.targetTemp : positive(_shot.avgTemp),
    grindSize: given(notes.grindSetting),
    grindWeight: positive(notes.doseIn),
    notes: given(notes.notes),
    rating: gaggimateRating(
      Number(_shot.rating) || 0,
      _options.maxRating,
      _options.step,
    ),
    beanName: given(notes.beanType),
  };
}

/** "0:31": a time of the shot, whole seconds. */
export function shotClock(_ms: number): string {
  return clockText((_ms || 0) / 1000);
}

/** A value of the sheet "Taken over": the field of the app and what it replaces. */
export interface ShotImportRow {
  readonly field: BrewFieldKey;
  /** The name of the field, a translation key. */
  readonly label: string;
  readonly value: string;
  /** The value of the brew it replaces, when there is one and it differs. */
  readonly before?: string;
}

/** The values of the brew an import replaces. */
export interface ShotImportBrew {
  readonly grind_size?: string;
  readonly brew_temperature?: number;
  readonly note?: string;
  readonly grind_weight?: number;
  readonly pressure_profile?: string;
  readonly brew_beverage_quantity?: number;
  readonly rating?: number;
}

export interface ShotImportFormat {
  readonly number: (_value: number, _digits: number) => string;
  /** Date and time of a unix time. */
  readonly time: (_unix: number) => string;
}

/**
 * The values of a shot in the order of the frame, named with the fields of
 * the app; each says what it replaces.
 */
type RowCandidate = [
  BrewFieldKey,
  string,
  string | undefined,
  string | undefined,
];

/** Each field an import may set: name, value of the shot, value of the brew. */
function rowCandidates(
  _shot: ShotImport,
  _brew: ShotImportBrew,
  _format: ShotImportFormat,
): RowCandidate[] {
  const unit = (value: number | undefined, digits: number, suffix: string) =>
    value > 0 ? `${_format.number(value, digits)} ${suffix}` : undefined;
  const clock = (ms: number | undefined) =>
    ms === undefined ? undefined : shotClock(ms);
  return [
    ['grind_size', 'BREW_DATA_GRIND_SIZE', _shot.grindSize, _brew.grind_size],
    [
      'brew_temperature',
      'BREW_DATA_BREW_TEMPERATURE',
      unit(_shot.temperature, 1, '°C'),
      unit(_brew.brew_temperature, 1, '°C'),
    ],
    ['note', 'BREW_DATA_NOTES', _shot.notes, _brew.note],
    [
      'grind_weight',
      'BREW_DATA_GRIND_WEIGHT',
      unit(_shot.grindWeight, 1, 'g'),
      unit(_brew.grind_weight, 1, 'g'),
    ],
    [
      'pressure_profile',
      'BREW_DATA_PRESSURE_PROFILE',
      given(_shot.profile),
      _brew.pressure_profile,
    ],
    ['brew_time', 'BREW_DATA_TIME', shotClock(_shot.ms), undefined],
    [
      'coffee_first_drip_time',
      'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
      clock(_shot.firstDripMs),
      undefined,
    ],
    [
      'brew_beverage_quantity',
      'BREW_DATA_BREW_BEVERAGE_QUANTITY',
      unit(_shot.beverageQuantity, 1, 'g'),
      unit(_brew.brew_beverage_quantity, 1, 'g'),
    ],
    [
      'rating',
      'BREW_DATA_RATING',
      _shot.rating === undefined ? undefined : String(_shot.rating),
      _brew.rating > 0 ? String(_brew.rating) : undefined,
    ],
    [
      'set_custom_brew_time',
      'BREW_CREATION_DATE',
      _shot.timestamp > 0 ? _format.time(_shot.timestamp) : undefined,
      undefined,
    ],
  ];
}

export function shotImportRows(
  _shot: ShotImport,
  _brew: ShotImportBrew,
  _format: ShotImportFormat,
): ShotImportRow[] {
  return rowCandidates(_shot, _brew, _format)
    .filter(([, , value]) => value !== undefined)
    .map(([field, label, value, before]) => ({
      field,
      label,
      value,
      ...(before !== undefined && before !== '' && before !== value
        ? { before }
        : {}),
    }));
}

export type ShotDay = 'today' | 'yesterday' | 'earlier' | 'unknown';

export interface ShotDayGroup<T> {
  readonly day: ShotDay;
  /** The start of the day; undefined for shots without a time. */
  readonly date?: Date;
  readonly shots: T[];
}

/** The shots by day, the newest first; shots without a time at the end. */
export function shotDayGroups<T extends { readonly timestamp: number }>(
  _shots: readonly T[],
  _now: Date,
): ShotDayGroup<T>[] {
  const today = moment(_now).startOf('day');
  const groups = new Map<number, ShotDayGroup<T>>();
  const unknown: T[] = [];
  const sorted = [..._shots].sort((a, b) => b.timestamp - a.timestamp);
  for (const shot of sorted) {
    if (!(shot.timestamp > 0)) {
      unknown.push(shot);
      continue;
    }
    const start = moment.unix(shot.timestamp).startOf('day');
    const key = start.valueOf();
    if (!groups.has(key)) {
      const daysAgo = today.diff(start, 'days');
      groups.set(key, {
        day: daysAgo === 0 ? 'today' : daysAgo === 1 ? 'yesterday' : 'earlier',
        date: start.toDate(),
        shots: [],
      });
    }
    groups.get(key).shots.push(shot);
  }
  const result = [...groups.values()];
  return unknown.length
    ? [...result, { day: 'unknown', shots: unknown }]
    : result;
}

/**
 * After an import the form shows the time of the shot, at the end when its
 * field is off, so the time it keeps can be seen and changed.
 */
export function withShotTime<T extends string>(
  _layout: readonly T[],
  _imported: boolean,
): readonly T[] {
  return !_imported || _layout.includes('set_custom_brew_time' as T)
    ? _layout
    : [..._layout, 'set_custom_brew_time' as T];
}

/** An open bean as the import looks for it by name. */
export interface ShotImportBean {
  readonly uuid: string;
  readonly name: string;
}

/**
 * The open bean the machine names, ignoring case; of several with that name
 * the first by name, as before.
 */
export function findShotBean(
  _beans: readonly ShotImportBean[],
  _name: string | undefined,
): ShotImportBean | undefined {
  const name = String(_name ?? '')
    .trim()
    .toLocaleLowerCase();
  if (name === '') {
    return undefined;
  }
  return _beans
    .filter((_bean) => String(_bean.name).toLocaleLowerCase() === name)
    .sort((a, b) => a.name.localeCompare(b.name))[0];
}

/** Numbers and times of an import in the language of the app. */
export function shotImportFormat(_lang: string): ShotImportFormat {
  return {
    number: (value, digits) =>
      numberText(value, _lang, { max: digits, min: digits }),
    time: (unix) =>
      new Intl.DateTimeFormat(languageTag(_lang), {
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(new Date(unix * 1000)),
  };
}

/** "8:12": the time of day a shot started, empty without one. */
export function shotTimeOfDay(_unix: number, _lang: string): string {
  return _unix > 0
    ? new Intl.DateTimeFormat(languageTag(_lang), {
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date(_unix * 1000))
    : '';
}

/** The import the form shows in its first line and at the fields it set. */
export interface FormShotImport {
  readonly machine: string;
  /** "8:12"; empty when the machine gave no time. */
  readonly time: string;
  /** The fields the import set, with what they replaced. */
  readonly rows: readonly ShotImportRow[];
}
