import { PreparationDeviceType } from '../../classes/preparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { IManageBrewParameter } from '../../interfaces/parameter/iManageBrewParameter';

/**
 * What the brew form, the brew details and the toolbar of the brew form show
 * for a preparation method. Which fields of a section are shown and in which
 * order is laid out by `brewFieldLayout`.
 */

type BrewParameter = keyof IManageBrewParameter;

interface ManagesBrewParameters {
  readonly manage_parameters: IManageBrewParameter;
}

interface BrewPreparation extends ManagesBrewParameters {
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

/** A section is shown as soon as one of its parameters is switched on. */
const SECTION_PARAMETERS = {
  before: [
    'grind_size',
    'grind_weight',
    'brew_temperature',
    'method_of_preparation',
    'bean_type',
    'mill',
    'mill_speed',
    'mill_timer',
    'water',
    'bean_weight_in',
    'vessel',
  ],
  // The pressure profile shows this section, though its field is laid out
  // before brewing.
  while: [
    'pressure_profile',
    'brew_temperature_time',
    'brew_time',
    'coffee_blooming_time',
    'coffee_first_drip_time',
  ],
  after: [
    'brew_quantity',
    'coffee_type',
    'coffee_concentration',
    'rating',
    'note',
    'set_custom_brew_time',
    'attachments',
    'tds',
    'brew_beverage_quantity',
  ],
} as const satisfies Record<string, readonly BrewParameter[]>;

/** Whether the brew timer offers a button that takes the blooming time. */
export function bloomTimerShown(
  _preparation: BrewPreparation,
  _settings: ManagesBrewParameters,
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
  _preparation: BrewPreparation & {
    readonly style_type: PREPARATION_STYLE_TYPE;
  },
  _settings: ManagesBrewParameters,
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

export type BrewSection = keyof typeof SECTION_PARAMETERS;

export function brewSectionShown(
  _section: BrewSection,
  _parameters: IManageBrewParameter,
): boolean {
  return SECTION_PARAMETERS[_section].some((key) => !!_parameters[key]);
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
