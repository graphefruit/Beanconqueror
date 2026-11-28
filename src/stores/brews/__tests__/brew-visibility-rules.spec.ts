import { PreparationDeviceType } from '../../../classes/preparationDevice';
import type { IManageBrewParameter } from '../../../interfaces/parameter/iManageBrewParameter';
import {
  brewFieldOrder,
  brewFieldVisible,
  BrewSection,
  brewSectionShown,
  hasActivePreparationTools,
  hasChoosableWater,
  hasPreparationDevice,
  managedBrewParameters,
  preparationDeviceConnected,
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

/** Which section each parameter shows on its own. */
const SHOWS: Record<Parameter, BrewSection | undefined> = {
  grind_size: 'before',
  grind_weight: 'before',
  brew_temperature: 'before',
  method_of_preparation: 'before',
  bean_type: 'before',
  mill: 'before',
  mill_speed: 'before',
  mill_timer: 'before',
  water: 'before',
  bean_weight_in: 'before',
  vessel: 'before',
  pressure_profile: 'while',
  brew_temperature_time: 'while',
  brew_time: 'while',
  coffee_blooming_time: 'while',
  coffee_first_drip_time: 'while',
  brew_quantity: 'after',
  coffee_type: 'after',
  coffee_concentration: 'after',
  rating: 'after',
  note: 'after',
  set_custom_brew_time: 'after',
  attachments: 'after',
  tds: 'after',
  brew_beverage_quantity: 'after',
  // Placed in a section, but never showing one by itself.
  method_of_preparation_tool: undefined,
  set_last_coffee_brew: undefined,
};

const SECTIONS: BrewSection[] = ['before', 'while', 'after'];

describe('brew visibility rules', () => {
  describe('brewSectionShown', () => {
    for (const key of ALL_PARAMETERS) {
      for (const section of SECTIONS) {
        const expected = SHOWS[key] === section;
        it(`${key} alone ${expected ? 'shows' : 'does not show'} "${section}"`, () => {
          expect(brewSectionShown(section, only(key))).toBe(expected);
        });
      }
    }

    it('shows no section without switched-on parameters', () => {
      for (const section of SECTIONS) {
        expect(brewSectionShown(section, only())).toBeFalse();
      }
    });

    it('counts a missing switch as off', () => {
      const parameters = { brew_time: true } as IManageBrewParameter;
      expect(brewSectionShown('while', parameters)).toBeTrue();
      expect(brewSectionShown('before', parameters)).toBeFalse();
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
