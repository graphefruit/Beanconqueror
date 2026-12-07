import { BluetoothTypes, ScaleType } from '../../classes/devices/types';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { IKnownBluetoothDevice } from '../../interfaces/settings/iKnownBluetoothDevice';
import { IScaleSetup, ScaleRole } from '../../interfaces/settings/iScaleSetup';
import { ISettings } from '../../interfaces/settings/iSettings';
import { DeepReadonly } from '../core/read-only';
import { deviceTitle, storedKnownDevices } from './known-device-rules';

type Setup = DeepReadonly<IScaleSetup>;
type Setups = readonly Setup[];

/** What the rules read of the settings; `scale_setups` may be missing (older settings). */
export type ScaleSetupSettings = DeepReadonly<
  Pick<
    ISettings,
    | 'scale_id'
    | 'scale_type'
    | 'bluetooth_scale_stay_connected'
    | 'bluetooth_command_delay'
    | 'bluetooth_scale_acaia_connection_mode'
    | 'acaia_heartbeat_command_delay'
  >
> & {
  readonly known_bluetooth_devices?: readonly DeepReadonly<IKnownBluetoothDevice>[];
  readonly scale_setups?: unknown;
};

export const SCALE_ROLES: readonly ScaleRole[] = ['all', 'espresso', 'filter'];

/** At most one scale per role and at most two with a role. */
export const MAX_SCALES_WITH_ROLE = 2;

function sameId(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isRole(value: unknown): value is ScaleRole {
  return SCALE_ROLES.includes(value as ScaleRole);
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

/** The entries that can be used, each built anew from its known fields. */
function sanitize(raw: unknown): IScaleSetup[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const setups: IScaleSetup[] = [];
  for (const entry of raw) {
    if (
      !isObject(entry) ||
      typeof entry.id !== 'string' ||
      entry.id === '' ||
      !isRole(entry.role) ||
      setups.some((setup) => sameId(setup.id, entry.id as string))
    ) {
      continue;
    }
    const setup: IScaleSetup = { id: entry.id, role: entry.role };
    if (typeof entry.stay_connected === 'boolean') {
      setup.stay_connected = entry.stay_connected;
    }
    const commandDelay = finiteNumber(entry.command_delay);
    if (commandDelay !== undefined) {
      setup.command_delay = commandDelay;
    }
    if (typeof entry.acaia_mode === 'string' && entry.acaia_mode !== '') {
      setup.acaia_mode = entry.acaia_mode;
    }
    const heartbeat = finiteNumber(entry.acaia_heartbeat);
    if (heartbeat !== undefined) {
      setup.acaia_heartbeat = heartbeat;
    }
    setups.push(setup);
  }
  return setups;
}

/** The known scales; the scale in use counts also when the list lacks it. */
function knownScales(
  settings: ScaleSetupSettings,
): { id: string; last_connected: number }[] {
  const scaleId = settings.scale_id ?? '';
  const known = (settings.known_bluetooth_devices ?? []).filter(
    (entry) => entry.kind === BluetoothTypes.SCALE,
  );
  return scaleId !== '' && !known.some((entry) => sameId(entry.id, scaleId))
    ? [...known, { id: scaleId, last_connected: 0 }]
    : known;
}

/** The role of a style: espresso, or filter for every other style. */
export function roleOfStyle(
  style: PREPARATION_STYLE_TYPE,
): Exclude<ScaleRole, 'all'> {
  return style === PREPARATION_STYLE_TYPE.ESPRESSO ? 'espresso' : 'filter';
}

export function setupOf(setups: Setups, id: string): Setup | undefined {
  return id === '' ? undefined : setups.find((setup) => sameId(setup.id, id));
}

/** The role of a scale; undefined for a scale without one. */
export function roleOfSetup(setups: Setups, id: string): ScaleRole | undefined {
  return setupOf(setups, id)?.role;
}

function holderOf(setups: Setups, role: ScaleRole): Setup | undefined {
  return setups.find((setup) => setup.role === role);
}

/**
 * The scale of a method by its style (`styleOf`, so a method without a
 * stored style has the one of its type): the one of the role of the style,
 * else the one for everything. A role beats "everything". Without a method
 * only the scale for everything fits.
 */
export function scaleFor(
  style: PREPARATION_STYLE_TYPE | undefined,
  setups: Setups,
): Setup | undefined {
  const role = style ? roleOfStyle(style) : undefined;
  return (role && holderOf(setups, role)) || holderOf(setups, 'all');
}

/** Two scales are set up, so the method decides which one is connected. */
export function differentRoles(setups: Setups): boolean {
  return setups.length >= MAX_SCALES_WITH_ROLE;
}

/**
 * The other scale that gets the former role of `id` when `id` takes `role`:
 * only when `id` already has a different role and the other one holds `role`.
 */
export function swapPartner(
  setups: Setups,
  id: string,
  role: ScaleRole,
): Setup | undefined {
  const own = setupOf(setups, id);
  const holder = holderOf(setups, role);
  return own && own.role !== role && holder && !sameId(holder.id, id)
    ? holder
    : undefined;
}

/**
 * The setups after `id` took `role`. A scale with a role swaps with the one
 * holding `role`. A new scale only takes a free role and only while fewer
 * than two scales have one; else the list stays as it is.
 */
export function assignRole(
  setups: Setups,
  id: string,
  role: ScaleRole,
): IScaleSetup[] {
  const own = setupOf(setups, id);
  const holder = holderOf(setups, role);
  if (!own) {
    if (holder || setups.length >= MAX_SCALES_WITH_ROLE) {
      return setups as IScaleSetup[];
    }
    return [...(setups as IScaleSetup[]), { id, role }];
  }
  if (own.role === role) {
    return setups as IScaleSetup[];
  }
  return setups.map((setup): IScaleSetup => {
    if (setup === own) {
      return { ...setup, role };
    }
    return setup === holder ? { ...setup, role: own.role } : setup;
  });
}

/** The setups without `id`; a single scale left over is for everything. */
export function afterForget(
  setups: Setups,
  id: string,
): { setups: IScaleSetup[]; promoted: string | undefined } {
  const left = setups.filter((setup) => !sameId(setup.id, id)) as IScaleSetup[];
  if (left.length === setups.length) {
    return { setups: setups as IScaleSetup[], promoted: undefined };
  }
  if (left.length === 1 && left[0].role !== 'all') {
    return { setups: [{ ...left[0], role: 'all' }], promoted: left[0].id };
  }
  return { setups: left, promoted: undefined };
}

/**
 * The setups as they hold now, read without writing anything:
 * - Settings without the field (before two scales) have the scale in use
 *   for everything.
 * - Scales no longer known (forgotten, or dropped by the limit of an older
 *   version) are left out.
 * - A scale in use without a setup was chosen by an older version ("Switch
 *   device"): it takes the role of the scale it replaced, which is the one
 *   that was stored as in use, so the one for everything, else the most
 *   recently connected; without any it is for everything.
 * - A role held twice goes to the scale in use, then to the most recently
 *   connected one; at most two scales keep a role, and a single one is for
 *   everything.
 */
export function readSetups(settings: ScaleSetupSettings): IScaleSetup[] {
  const scaleId = settings.scale_id ?? '';
  if (!Array.isArray(settings.scale_setups)) {
    return scaleId === '' ? [] : [{ id: scaleId, role: 'all' }];
  }
  const known = knownScales(settings);
  const lastConnected = (id: string) =>
    known.find((entry) => sameId(entry.id, id))?.last_connected ?? 0;
  let setups = sanitize(settings.scale_setups).filter((setup) =>
    known.some((entry) => sameId(entry.id, setup.id)),
  );

  if (scaleId !== '' && !setupOf(setups, scaleId)) {
    const replaced =
      holderOf(setups, 'all') ??
      [...setups].sort((a, b) => lastConnected(b.id) - lastConnected(a.id))[0];
    setups = [
      ...(replaced
        ? setups.map((setup) =>
            setup === replaced ? { id: scaleId, role: setup.role } : setup,
          )
        : [...setups, { id: scaleId, role: 'all' as ScaleRole }]),
    ];
  }

  const priority = [...setups].sort(
    (a, b) =>
      Number(sameId(b.id, scaleId)) - Number(sameId(a.id, scaleId)) ||
      lastConnected(b.id) - lastConnected(a.id),
  );
  const kept: IScaleSetup[] = [];
  for (const setup of priority) {
    if (
      kept.length < MAX_SCALES_WITH_ROLE &&
      !kept.some((other) => other.role === setup.role)
    ) {
      kept.push(setup);
    }
  }
  const ordered = setups.filter((setup) => kept.includes(setup));
  return ordered.length === 1 && ordered[0].role !== 'all'
    ? [{ ...ordered[0], role: 'all' }]
    : ordered;
}

/** The values of a scale that differ by brand; a missing one is the global setting. */
export interface ScaleSetupValues {
  readonly stayConnected: boolean;
  readonly commandDelay: number;
  readonly acaiaMode: string;
  readonly acaiaHeartbeat: number;
}

export function setupValues(
  settings: ScaleSetupSettings,
  id: string,
): ScaleSetupValues {
  const setup = setupOf(sanitize(settings.scale_setups), id);
  return {
    stayConnected:
      setup?.stay_connected ?? settings.bluetooth_scale_stay_connected,
    commandDelay: setup?.command_delay ?? settings.bluetooth_command_delay,
    acaiaMode:
      setup?.acaia_mode ?? settings.bluetooth_scale_acaia_connection_mode,
    acaiaHeartbeat:
      setup?.acaia_heartbeat ?? settings.acaia_heartbeat_command_delay,
  };
}

/**
 * The scale stored as in use (`scale_id`), so an older app version connects
 * a sensible one: the scale for everything, else the one used last.
 */
export function scaleIdToStore(setups: Setups, lastUsed: string): string {
  return (
    holderOf(setups, 'all')?.id ??
    setupOf(setups, lastUsed)?.id ??
    setups[0]?.id ??
    ''
  );
}

/** The scale connected after the app starts; `scaleId` is the one used last. */
export function scaleOnStart(
  setups: Setups,
  scaleId: string,
): Setup | undefined {
  return setupOf(setups, scaleIdToStore(setups, scaleId));
}

/** Beans are weighed on the connected scale, else the one for everything, else the one used last. */
export function scaleForBeanWeighing(
  setups: Setups,
  connectedId: string,
  scaleId: string,
): Setup | undefined {
  return setupOf(setups, connectedId) ?? scaleOnStart(setups, scaleId);
}

/**
 * Whether a scale that connects joins the brew being recorded. `recording`
 * is the scale the recording began with: undefined before the start, null
 * for none. With two scales only that scale joins (it reconnects by itself),
 * and a recording without a scale stays without one; with one scale every
 * connection joins, as before.
 */
export function scaleJoinsRecording(
  recording: string | null | undefined,
  id: string,
  twoScales: boolean,
): boolean {
  if (recording === undefined || !twoScales) {
    return true;
  }
  return recording !== null && sameId(recording, id);
}

/** The name the user knows a scale by (see deviceTitle); its id when it is not known. */
export function scaleTitle(settings: ScaleSetupSettings, id: string): string {
  const entry = (settings.known_bluetooth_devices ?? []).find(
    (device) => device.kind === BluetoothTypes.SCALE && sameId(device.id, id),
  );
  return entry ? deviceTitle(entry) : id;
}

/** The type of a scale: from the known devices, else from the scale in use. */
export function scaleTypeOf(
  settings: ScaleSetupSettings,
  id: string,
): ScaleType | null {
  const entry = (settings.known_bluetooth_devices ?? []).find(
    (device) => device.kind === BluetoothTypes.SCALE && sameId(device.id, id),
  );
  if (entry?.type) {
    return entry.type as ScaleType;
  }
  return sameId(settings.scale_id ?? '', id) ? settings.scale_type : null;
}

/** The fields of the settings that store `setups`, the scale in use following them. */
export function setupsPatch(
  settings: ScaleSetupSettings,
  setups: readonly IScaleSetup[],
  lastUsed: string = settings.scale_id ?? '',
): Pick<ISettings, 'scale_setups' | 'scale_id' | 'scale_type'> {
  const scaleId = scaleIdToStore(setups, lastUsed);
  return {
    scale_setups: [...setups],
    scale_id: scaleId,
    scale_type: scaleId === '' ? null : scaleTypeOf(settings, scaleId),
  };
}

/** The command delay a brand needs: the DiFluid scales miss commands sent close together. */
const BRAND_COMMAND_DELAY: Readonly<Record<string, number>> = {
  [ScaleType.DIFLUIDMICROBALANCE]: 300,
  [ScaleType.DIFLUIDMICROBALANCETI]: 300,
  [ScaleType.FELICITA]: 100,
};

export function brandCommandDelay(type: string): number | undefined {
  return BRAND_COMMAND_DELAY[type];
}

type ScalePatch = Partial<
  Pick<
    ISettings,
    'scale_setups' | 'scale_id' | 'scale_type' | 'bluetooth_command_delay'
  >
>;

/** `setupsPatch` for a scale whose type the known devices may not hold yet. */
function withNewScale(
  settings: ScaleSetupSettings,
  setups: readonly IScaleSetup[],
  lastUsed: string,
  id: string,
  type: string,
): ScalePatch {
  const patch: ScalePatch = setupsPatch(settings, setups, lastUsed);
  if (sameId(patch.scale_id ?? '', id)) {
    patch.scale_type = type as ScaleType;
    const delay = brandCommandDelay(type);
    // The scale for everything keeps the global value as before, for older versions.
    if (delay !== undefined && setupOf(setups, id)?.role === 'all') {
      patch.bluetooth_command_delay = delay;
    }
  }
  return patch;
}

/**
 * The fields to store after "Switch device" on a scale with a role: the new
 * scale takes the role of the old one, with the command delay of its brand;
 * the old one stays among the known devices without a role. Undefined when
 * the old scale has no role, so the switch stores as before.
 */
export function replacedScalePatch(
  settings: ScaleSetupSettings,
  oldId: string,
  newId: string,
  type: string,
): ScalePatch | undefined {
  if (!Array.isArray(settings.scale_setups)) {
    return undefined;
  }
  const setups = readSetups(settings);
  const old = setupOf(setups, oldId);
  if (!old) {
    return undefined;
  }
  const delay = brandCommandDelay(type);
  const next = setups
    .filter((setup) => setup === old || !sameId(setup.id, newId))
    .map((setup): IScaleSetup =>
      setup === old
        ? {
            id: newId,
            role: old.role,
            ...(delay === undefined ? {} : { command_delay: delay }),
          }
        : setup,
    );
  const lastUsed = sameId(settings.scale_id ?? '', oldId)
    ? newId
    : (settings.scale_id ?? '');
  return withNewScale(settings, next, lastUsed, newId, type);
}

/** The fields to store once a second scale was added with `role`; undefined when the role cannot be taken. */
export function addedScalePatch(
  settings: ScaleSetupSettings,
  id: string,
  role: ScaleRole,
  type: string,
): ScalePatch | undefined {
  const setups = readSetups(settings);
  const next = assignRole(setups, id, role);
  if (next === setups || next.length === setups.length) {
    return undefined;
  }
  const delay = brandCommandDelay(type);
  const added = next.map((setup) =>
    sameId(setup.id, id) && delay !== undefined
      ? { ...setup, command_delay: delay }
      : setup,
  );
  return withNewScale(settings, added, settings.scale_id ?? '', id, type);
}

/** The fields to store once the scale `id` took `role` (see assignRole). */
export function rolePatch(
  settings: ScaleSetupSettings,
  id: string,
  role: ScaleRole,
): ScalePatch {
  return setupsPatch(settings, assignRole(readSetups(settings), id, role));
}

/** The values of a scale that differ by brand. */
export type ScaleValues = Partial<
  Pick<
    IScaleSetup,
    'stay_connected' | 'command_delay' | 'acaia_mode' | 'acaia_heartbeat'
  >
>;

const GLOBAL_VALUE: Record<keyof ScaleValues, keyof ISettings> = {
  stay_connected: 'bluetooth_scale_stay_connected',
  command_delay: 'bluetooth_command_delay',
  acaia_mode: 'bluetooth_scale_acaia_connection_mode',
  acaia_heartbeat: 'acaia_heartbeat_command_delay',
};

/**
 * The fields to store for values of the scale `id`. The scale for
 * everything also writes the global settings, which older versions and
 * scales without a value of their own read.
 */
export function scaleValuesPatch(
  settings: ScaleSetupSettings,
  id: string,
  values: ScaleValues,
): Partial<ISettings> {
  const setups = readSetups(settings);
  const setup = setupOf(setups, id);
  const patch: Partial<ISettings> = {};
  if (!setup || setup.role === 'all') {
    for (const [key, value] of Object.entries(values)) {
      (patch as Record<string, unknown>)[
        GLOBAL_VALUE[key as keyof ScaleValues]
      ] = value;
    }
  }
  if (setup && Array.isArray(settings.scale_setups)) {
    patch.scale_setups = setups.map((entry) =>
      entry === setup ? { ...entry, ...values } : entry,
    );
  }
  return patch;
}

/**
 * The fields to store once the scale `id` is forgotten or left, and which
 * scale became the one for everything. Settings without the field change
 * nothing here: their scale in use is left as before.
 */
export function withoutScaleSetup(
  settings: ScaleSetupSettings,
  id: string,
): {
  patch: Partial<Pick<ISettings, 'scale_setups' | 'scale_id' | 'scale_type'>>;
  promoted: string | undefined;
} {
  if (!Array.isArray(settings.scale_setups)) {
    return { patch: {}, promoted: undefined };
  }
  const { setups, promoted } = afterForget(readSetups(settings), id);
  const lastUsed = sameId(settings.scale_id ?? '', id)
    ? ''
    : (settings.scale_id ?? '');
  return { patch: setupsPatch(settings, setups, lastUsed), promoted };
}

/**
 * Imported settings with the scale setups of this phone kept: the phone's
 * entries win, those of the backup only come for a free role and a scale
 * known after merging, at most two in all. The scale in use follows the
 * merged setups. Unchanged when neither side has setups, as before.
 */
export function withDeviceScaleSetups<T>(imported: T, device: unknown): T {
  if (!isObject(imported)) {
    return imported;
  }
  const phone = isObject(device) ? device : {};
  if (
    !Array.isArray(imported.scale_setups) &&
    !Array.isArray(phone.scale_setups)
  ) {
    return imported;
  }
  const importedSettings = imported as unknown as ScaleSetupSettings;
  const phoneSettings = {
    ...phone,
    known_bluetooth_devices: storedKnownDevices(phone),
  } as unknown as ScaleSetupSettings;
  const known = storedKnownDevices(imported);
  const merged: IScaleSetup[] = readSetups(phoneSettings);
  const fromBackup = Array.isArray(imported.scale_setups)
    ? sanitize(imported.scale_setups)
    : readSetups({ ...importedSettings, scale_setups: undefined });
  for (const setup of fromBackup) {
    if (
      merged.length < MAX_SCALES_WITH_ROLE &&
      !holderOf(merged, setup.role) &&
      !setupOf(merged, setup.id) &&
      known.some((entry) => sameId(entry.id, setup.id))
    ) {
      merged.push(setup);
    }
  }
  const scaleId = scaleIdToStore(merged, text(phone.scale_id));
  const lookup = {
    ...importedSettings,
    known_bluetooth_devices: known,
  } as ScaleSetupSettings;
  const ownType = sameId(text(phone.scale_id), scaleId)
    ? (phone.scale_type as ScaleType | null)
    : null;
  return {
    ...imported,
    scale_setups: merged,
    scale_id: scaleId,
    scale_type:
      scaleId === '' ? null : (scaleTypeOf(lookup, scaleId) ?? ownType),
  };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
