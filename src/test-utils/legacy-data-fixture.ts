import { Accessory } from '../classes/accessory/accessory';
import { Bean } from '../classes/bean/bean';
import BaristamodeBrew from '../classes/brew/baristamodeBrew';
import { Brew } from '../classes/brew/brew';
import { Graph } from '../classes/graph/graph';
import { GreenBean } from '../classes/green-bean/green-bean';
import { Mill } from '../classes/mill/mill';
import { Preparation } from '../classes/preparation/preparation';
import { PreparationTool } from '../classes/preparation/preparationTool';
import { RoastingMachine } from '../classes/roasting-machine/roasting-machine';
import { Settings } from '../classes/settings/settings';
import { Vessel } from '../classes/vessel/vessel';
import { Water } from '../classes/water/water';

/** First unix timestamp (seconds) used by the generated entries. */
export const LEGACY_FIXTURE_START = 1_600_000_000;

/** Uuid shared by two identical brews, as found in long used installations. */
export const LEGACY_DUPLICATE_BREW_UUID = 'brew-duplicate';
/** Brew whose unix timestamp is stored in milliseconds. */
export const LEGACY_MILLISECONDS_BREW_UUID = 'brew-milliseconds';
/** Brew without a unix timestamp. */
export const LEGACY_NO_TIMESTAMP_BREW_UUID = 'brew-no-timestamp';

/** An entry as it is written to storage. */
export type StoredEntry = Record<string, any>;

/** Stored data as an instance of the class would be written to storage. */
function stored<T>(_instance: T, _uuid: string, _index: number): StoredEntry {
  const raw: StoredEntry = JSON.parse(JSON.stringify(_instance));
  raw.config.uuid = _uuid;
  raw.config.unix_timestamp = LEGACY_FIXTURE_START + _index * 60;
  return raw;
}

function many<T>(
  _prefix: string,
  _count: number,
  _create: (index: number) => T,
): StoredEntry[] {
  return Array.from({ length: _count }, (_, i) =>
    stored(_create(i), `${_prefix}-${i}`, i),
  );
}

export interface LegacyDataOptions {
  /** Number of regular brews, without the special ones. Default 1203. */
  brews?: number;
  /** Number of beans. Default 40. */
  beans?: number;
  /** The data updates done, UPDATE_1 up to this one. Default 15. */
  dataUpdatesDone?: number;
}

/**
 * Synthetic data as an app version without change tracking stores it: no
 * change info in any config, settings without a user profile and all data
 * updates up to UPDATE_15 done (see `dataUpdatesDone`).
 *
 * Contains every collection, attachments with and without a leading slash,
 * flow profiles, a preparation with tools, a pair of identical brews that
 * share a uuid, one brew with a unix timestamp in milliseconds and one
 * without a unix timestamp.
 */
export function createLegacyData(
  _options: LegacyDataOptions = {},
): Record<string, any> {
  const brewCount = _options.brews ?? 1203;
  const beanCount = _options.beans ?? 40;

  const settings: StoredEntry = JSON.parse(JSON.stringify(new Settings()));
  delete settings.user;

  const beans = many('bean', beanCount, (i) => {
    const bean = new Bean();
    bean.name = `Bean ${i}`;
    bean.attachments = i === 0 ? ['photo_x.jpg', '/photo_y.jpg'] : [];
    return bean;
  });

  const preparation = stored(new Preparation(), 'preparation-0', 0);
  preparation.name = 'V60';
  preparation.tools = ['filter', 'kettle'].map((_name, i) => {
    const tool = new PreparationTool();
    tool.name = _name;
    return stored(tool, `tool-${i}`, i);
  });

  const brews = many('brew', brewCount, (i) => {
    const brew = new Brew();
    brew.bean = `bean-${i % beanCount}`;
    brew.method_of_preparation = 'preparation-0';
    brew.mill = 'mill-0';
    brew.grind_weight = 18;
    return brew;
  });
  for (let i = 0; i < brewCount; i += 4) {
    brews[i].flow_profile = `brews/${brews[i].config.uuid}_flow_profile.json`;
  }
  const duplicate = stored(new Brew(), LEGACY_DUPLICATE_BREW_UUID, brewCount);
  duplicate.note = 'stored twice';
  const milliseconds = stored(
    new Brew(),
    LEGACY_MILLISECONDS_BREW_UUID,
    brewCount + 1,
  );
  milliseconds.config.unix_timestamp = (LEGACY_FIXTURE_START + 30) * 1000;
  const noTimestamp = stored(
    new Brew(),
    LEGACY_NO_TIMESTAMP_BREW_UUID,
    brewCount + 2,
  );
  delete noTimestamp.config.unix_timestamp;
  brews.push(duplicate, structuredClone(duplicate), milliseconds, noTimestamp);

  const graph = stored(new Graph(), 'graph-0', 0);
  graph.flow_profile = 'graphs/graph-0_flow_profile.json';

  const baristamodeBrews = many('barista', 3, () => new BaristamodeBrew());
  baristamodeBrews[0].flow_profile = 'baristamode/barista-0_flow_profile.json';

  const updatedDataVersions = Array.from(
    { length: _options.dataUpdatesDone ?? 15 },
    (_, i) => `UPDATE_${i + 1}`,
  );

  return {
    VERSION: [
      {
        config: { uuid: 'version-0', unix_timestamp: LEGACY_FIXTURE_START },
        alreadyDisplayedVersions: ['8.8.0'],
        updatedDataVersions,
      },
    ],
    SETTINGS: [settings],
    BEANS: beans,
    BREWS: brews,
    PREPARATION: [preparation],
    MILL: many('mill', 2, () => new Mill()),
    WATER: many('water', 2, () => new Water()),
    VESSEL: many('vessel', 2, () => new Vessel()),
    ACCESSORY: many('accessory', 2, () => new Accessory()),
    GREEN_BEANS: many('green-bean', 2, () => new GreenBean()),
    ROASTING_MACHINES: many('roasting-machine', 1, () => new RoastingMachine()),
    GRAPH: [graph],
    BARISTAMODE_BREWS: baristamodeBrews,
  };
}

/** Brew that keeps the field forms of older app versions. */
export const LEGACY_OLD_FORMS_BREW_UUID = 'brew-1';
/** Bean that keeps the field forms of older app versions. */
export const LEGACY_OLD_FORMS_BEAN_UUID = 'bean-1';

/**
 * A backup file of 8.x as an import reads it: the data of createLegacyData()
 * with the forms older versions left in stored entries. Numbers stored as
 * text (what Brew/Bean.fixDataTypes() repair), names stored as a number or
 * null, filled nested values, empty and null values, attachments with and without a leading slash, a
 * reference to an imported flow profile, and a field this app version does
 * not know, which a backup has to carry along all the same. The settings
 * hold a password, which backup files leave out. The brew keeps its vessel
 * as name and weight, as 8.x did.
 */
export function createLegacyBackup(): Record<string, any> {
  const data = createLegacyData();
  const brew = data.BREWS.find(
    (_brew: StoredEntry) => _brew.config.uuid === LEGACY_OLD_FORMS_BREW_UUID,
  );
  Object.assign(brew, {
    grind_size: '2.5',
    grind_weight: '18.5',
    brew_quantity: '250',
    brew_temperature: '93',
    brew_time: '185',
    mill_speed: '',
    coffee_blooming_time: '30',
    coffee_first_drip_time: null,
    tds: 1.35,
    rating: 4.5,
    note: 'Ümlaut, emoji ☕ and\nnew line',
    attachments: ['/brew_a.jpg', 'brew_b.jpg'],
    method_of_preparation_tools: ['tool-0', 'tool-1'],
    coordinates: { latitude: 52.52, longitude: 13.405, accuracy: 12 },
    reference_flow_profile: {
      type: 'IMPORTED_GRAPH',
      uuid: 'graph-0',
    },
    legacy_unknown_field: { nested: [1, 'a', null, { deep: true }] },
    vessel_name: 'Carafe ',
    vessel_weight: '300,5',
  });
  delete brew.vessel;
  brew.cupped_flavor.custom_flavors = ['plum', 'cocoa'];
  brew.cupped_flavor.predefined_flavors = { 12: true };

  const bean = data.BEANS.find(
    (_bean: StoredEntry) => _bean.config.uuid === LEGACY_OLD_FORMS_BEAN_UUID,
  );
  Object.assign(bean, {
    cost: '12.50',
    weight: '250',
    roastingDate: '2020-09-01T00:00:00.000Z',
    frozenDate: '2020-09-05T00:00:00.000Z',
    frozenNote: '',
    url: null,
    attachments: ['/bean_a.jpg'],
    bean_information: [
      {
        country: 'Ethiopia',
        region: 'Guji',
        variety: 'Heirloom',
        percentage: 60,
      },
      { country: 'Kenya', variety: 'SL28', percentage: '40' },
    ],
  });
  bean.cupped_flavor.custom_flavors = ['jasmine'];

  data.SETTINGS[0].brew_order.before.grind_size = 3;
  data.SETTINGS[0].graph_colors = { weight: '#123456' };
  data.SETTINGS[0].visualizer_password = 'secret';
  [data.ROASTING_MACHINES[0].name, data.GRAPH[0].name] = [null, 1904];
  // 8.x had no list of vessels.
  delete data.VESSEL;
  return data;
}

/**
 * Paths below `_path` whose value in `_expected` is not found in `_actual`.
 * Fields `_actual` has in addition do not count.
 */
function lostFields(
  _expected: unknown,
  _actual: unknown,
  _path = '',
): string[] {
  if (typeof _expected !== 'object' || _expected === null) {
    return Object.is(_expected, _actual) ? [] : [_path];
  }
  if (typeof _actual !== 'object' || _actual === null) {
    return [_path];
  }
  return Object.entries(_expected).flatMap(([_key, _value]) =>
    lostFields(
      _value,
      (_actual as Record<string, unknown>)[_key],
      `${_path}.${_key}`,
    ),
  );
}

/** Entries are found by uuid, so a removed identical copy loses nothing. */
export function lostEntryFields(
  _expected: Record<string, any>,
  _actual: Record<string, any>,
): string[] {
  return Object.entries(_expected).flatMap(([_collection, _entries]) =>
    (_entries as any[]).flatMap((_entry, _i) => {
      const uuid: string | undefined = _entry?.config?.uuid || undefined;
      const stored = (_actual[_collection] ?? []).find((_other: any) =>
        uuid ? _other?.config?.uuid === uuid : true,
      );
      return lostFields(_entry, stored, `${_collection}[${uuid ?? _i}]`);
    }),
  );
}
