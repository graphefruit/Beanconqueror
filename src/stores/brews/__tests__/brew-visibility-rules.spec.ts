import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { IManageBrewParameter } from '../../../interfaces/parameter/iManageBrewParameter';
import {
  bloomTimerShown,
  brewFieldOrder,
  brewFieldVisible,
  clearsHiddenValue,
  dripTimerShown,
  firstDripDetected,
  hasActivePreparationTools,
  hasChoosableWater,
  hasPreparationDevice,
  managedBrewParameters,
  MEASURED_BREW_FIELDS,
  preparationDeviceConnected,
  takenFromBrew,
} from '../brew-visibility-rules';

type Parameter = keyof IManageBrewParameter;

const ALL_PARAMETERS: Parameter[] = [
  'brew_temperature_time',
  'brew_time',
  'grind_size',
  'grind_weight',
  'mill',
  'mill_speed',
  'mill_timer',
  'pressure_profile',
  'method_of_preparation',
  'brew_quantity',
  'bean_type',
  'brew_temperature',
  'note',
  'coffee_type',
  'coffee_concentration',
  'coffee_first_drip_time',
  'coffee_blooming_time',
  'rating',
  'tds',
  'brew_beverage_quantity',
  'attachments',
  'set_last_coffee_brew',
  'set_custom_brew_time',
  'method_of_preparation_tool',
  'water',
  'bean_weight_in',
  'vessel',
];

/** Parameters with only `_on` switched on. */
function only(..._on: Parameter[]): IManageBrewParameter {
  const parameters = {} as Record<Parameter, boolean>;
  for (const key of ALL_PARAMETERS) {
    parameters[key] = _on.includes(key);
  }
  return parameters;
}

describe('brew visibility rules', () => {
  describe('clearsHiddenValue', () => {
    for (const key of MEASURED_BREW_FIELDS) {
      it(`keeps ${key} that timer or device measured, also when its field is off`, () => {
        expect(clearsHiddenValue(only(), key, new Set([key]))).toBeFalse();
        expect(clearsHiddenValue(only(), key, new Set())).toBeTrue();
        expect(clearsHiddenValue(only(key), key, new Set())).toBeFalse();
      });
    }

    it('empties a hidden field that nothing measured', () => {
      expect(
        clearsHiddenValue(only(), 'note', new Set(MEASURED_BREW_FIELDS)),
      ).toBeTrue();
      expect(clearsHiddenValue(only('note'), 'note', new Set())).toBeFalse();
    });
  });

  describe('takenFromBrew', () => {
    it('takes a field switched on that is in the form', () => {
      const takes = takenFromBrew({ grind_size: true }, { grind_size: true });

      expect(takes('grind_size')).toBeTrue();
    });

    it('takes nothing of a field out of the form, whatever its switch', () => {
      const takes = takenFromBrew(
        { grind_size: true, note: true },
        { grind_size: false },
      );

      expect(takes('grind_size')).toBeFalse();
      // A switch an old preparation never stored counts as out of the form.
      expect(takes('note')).toBeFalse();
    });

    it('takes nothing of a field in the form that is not switched on', () => {
      const takes = takenFromBrew(
        { vessel: false },
        { vessel: true, note: true },
      );

      expect(takes('vessel')).toBeFalse();
      expect(takes('note')).toBeFalse();
    });
  });

  describe('managedBrewParameters', () => {
    const settings = { manage_parameters: only('grind_size') };
    const own = only('brew_time');
    const cases: [boolean | string | undefined, IManageBrewParameter][] = [
      [true, own],
      [false, settings.manage_parameters],
      [undefined, settings.manage_parameters],
      // Only a real true switches the parameters of the preparation on.
      ['true', settings.manage_parameters],
    ];
    for (const [useCustom, expected] of cases) {
      it(`uses the ${expected === own ? 'preparation' : 'global'} parameters for use_custom_parameters=${String(useCustom)}`, () => {
        const preparation = {
          use_custom_parameters: useCustom as boolean,
          manage_parameters: own,
        };
        expect(managedBrewParameters(preparation, settings)).toBe(expected);
      });
    }
  });

  describe('brewFieldVisible and brewFieldOrder', () => {
    const cases: [boolean, boolean, boolean, boolean][] = [
      [true, false, false, true],
      [false, true, false, false],
      [true, false, true, false],
      [false, true, true, true],
    ];
    for (const [settingsField, preparationField, custom, expected] of cases) {
      it(`settings=${settingsField} preparation=${preparationField} custom=${custom} -> ${expected}`, () => {
        expect(brewFieldVisible(settingsField, preparationField, custom)).toBe(
          expected,
        );
      });
    }

    it('takes the order of the preparation only with custom parameters', () => {
      expect(brewFieldOrder(1, 2, false)).toBe(1);
      expect(brewFieldOrder(1, 2, true)).toBe(2);
    });
  });

  describe('brew timer buttons', () => {
    const settingsWith = (...on: Parameter[]) => ({
      manage_parameters: only(...on),
    });
    const method = (
      useCustom: boolean,
      style: PREPARATION_STYLE_TYPE,
      ...on: Parameter[]
    ) => ({
      use_custom_parameters: useCustom,
      style_type: style,
      manage_parameters: only(...on),
    });
    const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

    it('takes the blooming time when the managed parameters switch it on', () => {
      const settings = settingsWith('coffee_blooming_time');
      expect(bloomTimerShown(method(false, POUR_OVER), settings)).toBeTrue();
      expect(bloomTimerShown(method(true, POUR_OVER), settings)).toBeFalse();
      expect(
        bloomTimerShown(
          method(true, POUR_OVER, 'coffee_blooming_time'),
          settingsWith(),
        ),
      ).toBeTrue();
    });

    const dripCases: [
      ReturnType<typeof method>,
      ReturnType<typeof settingsWith>,
      boolean,
    ][] = [
      // The global first drip shows the button for espresso only.
      [method(false, ESPRESSO), settingsWith('coffee_first_drip_time'), true],
      [method(false, POUR_OVER), settingsWith('coffee_first_drip_time'), false],
      [method(false, ESPRESSO), settingsWith(), false],
      // A method's own first drip shows it for every style.
      [method(true, POUR_OVER, 'coffee_first_drip_time'), settingsWith(), true],
      [method(true, ESPRESSO, 'coffee_first_drip_time'), settingsWith(), true],
      [method(true, ESPRESSO), settingsWith('coffee_first_drip_time'), false],
    ];
    it('offers no first drip button where a scale finds the first drip of an espresso', () => {
      const own = method(true, ESPRESSO, 'coffee_first_drip_time');
      const filter = method(true, POUR_OVER, 'coffee_first_drip_time');
      expect(dripTimerShown(own, settingsWith(), true)).toBeFalse();
      expect(dripTimerShown(own, settingsWith(), false)).toBeTrue();
      expect(dripTimerShown(filter, settingsWith(), true)).toBeTrue();
      expect(firstDripDetected(ESPRESSO, true)).toBeTrue();
      expect(firstDripDetected(ESPRESSO, false)).toBeFalse();
      expect(firstDripDetected(POUR_OVER, true)).toBeFalse();
      expect(firstDripDetected(undefined, true)).toBeFalse();
    });

    for (const [preparation, settings, expected] of dripCases) {
      it(`first drip for ${preparation.style_type} custom=${preparation.use_custom_parameters} own=${preparation.manage_parameters.coffee_first_drip_time} global=${settings.manage_parameters.coffee_first_drip_time} -> ${expected}`, () => {
        expect(dripTimerShown(preparation, settings)).toBe(expected);
      });
    }
  });

  describe('preparation device', () => {
    const typeCases: [PreparationDeviceType | undefined, boolean][] = [
      [PreparationDeviceType.NONE, false],
      [PreparationDeviceType.SANREMO_YOU, true],
      [PreparationDeviceType.XENIA, true],
      // Without a preparation the toolbar shows the chip as before.
      [undefined, true],
    ];
    for (const [type, expected] of typeCases) {
      it(`hasPreparationDevice(${String(type)}) is ${expected}`, () => {
        expect(hasPreparationDevice(type)).toBe(expected);
      });
    }

    const connectionCases: [
      object | undefined,
      PreparationDeviceType,
      boolean,
    ][] = [
      [{}, PreparationDeviceType.SANREMO_YOU, true],
      [{}, PreparationDeviceType.NONE, false],
      [undefined, PreparationDeviceType.SANREMO_YOU, false],
      [undefined, PreparationDeviceType.NONE, false],
    ];
    for (const [device, type, expected] of connectionCases) {
      it(`connected with device=${!!device} brew type=${type} is ${expected}`, () => {
        expect(preparationDeviceConnected(device, type)).toBe(expected);
      });
    }
  });

  describe('choosable entries', () => {
    it('has tools when one is not archived', () => {
      expect(hasActivePreparationTools([])).toBeFalse();
      expect(hasActivePreparationTools([{ archived: true }])).toBeFalse();
      expect(
        hasActivePreparationTools([{ archived: true }, { archived: false }]),
      ).toBeTrue();
    });

    const waterCases: [{ finished: boolean }[], boolean, boolean][] = [
      [[], false, false],
      [[], true, false],
      [[{ finished: true }], false, false],
      [[{ finished: true }], true, true],
      [[{ finished: true }, { finished: false }], false, true],
    ];
    for (const [waters, isEdit, expected] of waterCases) {
      it(`water ${JSON.stringify(waters)} edit=${isEdit} -> ${expected}`, () => {
        expect(hasChoosableWater(waters, isEdit)).toBe(expected);
      });
    }
  });
});
