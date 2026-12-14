import { PreparationDeviceType } from '../../classes/preparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { IBrewParameter } from '../../interfaces/parameter/iBrewParameter';
import type { IManageBrewParameter } from '../../interfaces/parameter/iManageBrewParameter';

/**
 * What the brew form, the brew details and the toolbar of the brew form show
 * for a preparation. Which fields are shown and in which order is laid
 * out by `brewFieldLayout`.
 */

type BrewParameter = keyof IManageBrewParameter;

interface ManagesBrewParameters {
  readonly manage_parameters: IManageBrewParameter;
}

interface BrewPreparation extends ManagesBrewParameters {
  readonly use_custom_parameters: boolean;
}

/** What the timer buttons read: also the switches of a stored method. */
interface ManagesTimerParameters {
  readonly manage_parameters: Readonly<
    Pick<
      IManageBrewParameter,
      'coffee_blooming_time' | 'coffee_first_drip_time'
    >
  >;
}

interface TimerPreparation extends ManagesTimerParameters {
  readonly use_custom_parameters: boolean;
}

/**
 * The switched-on parameters: those of the preparation when it uses custom
 * parameters, the global ones otherwise.
 */
export function managedBrewParameters(
  _preparation: BrewPreparation,
  _settings: ManagesBrewParameters,
): IManageBrewParameter {
  return _preparation.use_custom_parameters === true
    ? _preparation.manage_parameters
    : _settings.manage_parameters;
}

/**
 * Whether a new brew takes the value of a field from another brew: `_wanted`
 * (presetting with the last brew, or repeating) switches it on and the field
 * is in the form. A field out of the form keeps its switch for when it is
 * back. The brew quantity of an espresso follows its switch, as saving
 * does, though its form hides it.
 */
export function takenFromBrew(
  _wanted: Readonly<Partial<IBrewParameter>>,
  _inForm: Readonly<Partial<IManageBrewParameter>>,
): (_key: keyof IBrewParameter) => boolean {
  return (_key) => !!_wanted[_key] && !!_inForm[_key];
}

export function brewFieldVisible(
  _settingsField: boolean,
  _preparationField: boolean,
  _useCustomPreparation: boolean,
): boolean {
  return _useCustomPreparation ? _preparationField : _settingsField;
}

export function brewFieldOrder(
  _settingsOrder: number,
  _preparationOrder: number,
  _useCustomPreparation: boolean,
): number {
  return _useCustomPreparation ? _preparationOrder : _settingsOrder;
}

/** The times and quantities, which the timer or a device can measure. */
export const MEASURED_BREW_FIELDS = [
  'brew_time',
  'coffee_blooming_time',
  'coffee_first_drip_time',
  'brew_temperature_time',
  'brew_quantity',
  'brew_beverage_quantity',
] as const satisfies readonly BrewParameter[];

export type MeasuredBrewField = (typeof MEASURED_BREW_FIELDS)[number];

/**
 * Whether saving a new brew empties the value of `key`: its field is
 * switched off, and it is not `kept` (measured in this brew). With "Start"
 * the timer runs whatever fields are shown.
 */
export function clearsHiddenValue(
  _parameters: IManageBrewParameter,
  _key: BrewParameter,
  _kept: ReadonlySet<string>,
): boolean {
  return !_parameters[_key] && !_kept.has(_key);
}

/** Whether the brew timer offers a button that takes the blooming time. */
export function bloomTimerShown(
  _preparation: TimerPreparation,
  _settings: ManagesTimerParameters,
): boolean {
  return brewFieldVisible(
    _settings.manage_parameters.coffee_blooming_time,
    _preparation.manage_parameters.coffee_blooming_time,
    _preparation.use_custom_parameters,
  );
}

/**
 * Whether the app sets the first drip itself: an espresso whose weight a
 * scale or machine delivers. Then the timer offers no button for it; the
 * time is changed by a tap on its mark in the graph.
 */
export function firstDripDetected(
  style: PREPARATION_STYLE_TYPE | undefined,
  weightDelivered: boolean,
): boolean {
  return style === PREPARATION_STYLE_TYPE.ESPRESSO && weightDelivered;
}

/**
 * Whether the brew timer offers a button that takes the first drip: with an
 * espresso method, and whenever a method switches the first drip on itself,
 * unless the app sets the first drip itself.
 */
export function dripTimerShown(
  _preparation: TimerPreparation & {
    readonly style_type: PREPARATION_STYLE_TYPE;
  },
  _settings: ManagesTimerParameters,
  weightDelivered = false,
): boolean {
  if (firstDripDetected(_preparation.style_type, weightDelivered)) {
    return false;
  }
  const ownFirstDrip = _preparation.manage_parameters.coffee_first_drip_time;
  return (
    (brewFieldVisible(
      _settings.manage_parameters.coffee_first_drip_time,
      ownFirstDrip,
      _preparation.use_custom_parameters,
    ) &&
      _preparation.style_type === PREPARATION_STYLE_TYPE.ESPRESSO) ||
    (_preparation.use_custom_parameters && ownFirstDrip)
  );
}

/** Whether the preparation is linked to a machine, connected or not. */
export function hasPreparationDevice(
  _type: PreparationDeviceType | undefined,
): boolean {
  return _type !== PreparationDeviceType.NONE;
}

/** Whether the linked machine is connected for this brew. */
export function preparationDeviceConnected(
  _device: object | undefined,
  _brewDeviceType: PreparationDeviceType,
): boolean {
  return !!_device && _brewDeviceType !== PreparationDeviceType.NONE;
}

/** Whether the preparation has tools to choose from. */
export function hasActivePreparationTools(
  _tools: readonly { archived: boolean }[],
): boolean {
  return _tools.some((tool) => tool.archived === false);
}

/**
 * Whether there is water to choose. A brew being edited keeps its water,
 * so finished water counts there as well.
 */
export function hasChoosableWater(
  _waters: readonly { finished: boolean }[],
  _isEdit: boolean,
): boolean {
  return _isEdit ? _waters.length > 0 : _waters.some((e) => !e.finished);
}
