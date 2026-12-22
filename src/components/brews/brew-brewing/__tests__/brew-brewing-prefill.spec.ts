import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../../enums/brews/brewQuantityTypes';
import { REFERENCE_GRAPH_TYPE } from '../../../../enums/brews/referenceGraphType';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { prefillIndex } from '../../../../stores/brews/brew-prefill-index';
import { BrewBrewingComponent } from '../brew-brewing.component';

type Switches = Settings['default_last_coffee_parameters'];

function allOff(switches: object): void {
  for (const key of Object.keys(switches)) {
    if (typeof switches[key] === 'boolean') {
      switches[key] = false;
    }
  }
}

/**
 * A new brew can start with the values of the last brew, and repeating a brew
 * starts with the values of that brew. Each value is taken over only when its
 * switch is on: those of a preparation with its own parameters, otherwise
 * those of the settings.
 */
describe('BrewBrewingComponent values taken over from another brew', () => {
  let component: BrewBrewingComponent;
  let settings: Settings;
  let preparation: Preparation;
  let beans: Record<string, { finished: boolean; config: { uuid: string } }>;
  let mills: Record<string, { finished: boolean; config: { uuid: string } }>;
  let brews: Brew[];
  let markForCheck: jasmine.Spy;

  beforeEach(() => {
    settings = new Settings();
    preparation = new Preparation();
    for (const holder of [settings, preparation]) {
      allOff(holder.default_last_coffee_parameters);
      allOff(holder.repeat_coffee_parameters);
    }
    settings.manage_parameters.set_last_coffee_brew = false;
    preparation.manage_parameters.set_last_coffee_brew = false;
    preparation.use_custom_parameters = false;
    beans = {};
    mills = {};
    brews = [];
    markForCheck = jasmine.createSpy('markForCheck');

    const data = new Brew();
    spyOn(data, 'getPreparation').and.returnValue(preparation);
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      data,
      settings,
      choosenPreparation: preparation,
      uiBeanStorage: { getByUUID: (uuid: string) => beans[uuid] },
      millStore: { entries: () => Object.values(mills) },
      prefill: { index: () => prefillIndex(brews) },
      uiPreparationStorage: { getByUUID: () => undefined },
      changeDetectorRef: { markForCheck },
    });
  });

  function source(values: Partial<Brew>): Brew {
    return Object.assign(new Brew(), {
      grind_size: '12',
      grind_weight: 18,
      note: 'Sweet',
      brew_quantity: 250,
      brew_quantity_type: 'ML' as BREW_QUANTITY_TYPES_ENUM,
      brew_beverage_quantity: 36,
      brew_beverage_quantity_type: 'GR' as BREW_QUANTITY_TYPES_ENUM,
      ...values,
    });
  }

  const presetFromLastBrew = (brew: Brew) =>
    component['__loadBrew'](brew, false);
  const repeat = (brew: Brew) => component['__loadBrew'](brew, true);

  function switchOn(switches: Partial<Switches>, ...keys: (keyof Switches)[]) {
    for (const key of keys) {
      switches[key] = true;
    }
  }

  describe('presetting with the last brew', () => {
    it('takes over only the values switched on', async () => {
      switchOn(settings.default_last_coffee_parameters, 'grind_size', 'note');

      await presetFromLastBrew(source({}));

      expect(component.data.grind_size).toBe('12');
      expect(component.data.note).toBe('Sweet');
      expect(component.data.grind_weight).toBe(0);
      expect(component.data.brew_quantity).toBe(0);
    });

    it('takes over amounts together with their unit', async () => {
      switchOn(
        settings.default_last_coffee_parameters,
        'brew_quantity',
        'brew_beverage_quantity',
      );

      await presetFromLastBrew(source({}));

      expect(component.data.brew_quantity).toBe(250);
      expect(component.data.brew_quantity_type).toBe('ML');
      expect(component.data.brew_beverage_quantity).toBe(36);
      expect(component.data.brew_beverage_quantity_type).toBe('GR');
    });

    it('follows the switches of a preparation with its own parameters', async () => {
      preparation.use_custom_parameters = true;
      preparation.manage_parameters.set_last_coffee_brew = true;
      switchOn(preparation.default_last_coffee_parameters, 'grind_size');
      switchOn(settings.default_last_coffee_parameters, 'note');

      await presetFromLastBrew(source({}));

      expect(component.data.grind_size).toBe('12');
      expect(component.data.note).toBe('');
    });

    it('follows the settings when the preparation with its own parameters does not preset', async () => {
      preparation.use_custom_parameters = true;
      preparation.manage_parameters.set_last_coffee_brew = false;
      switchOn(preparation.default_last_coffee_parameters, 'grind_size');
      switchOn(settings.default_last_coffee_parameters, 'note');

      await presetFromLastBrew(source({}));

      expect(component.data.grind_size).toBe('');
      expect(component.data.note).toBe('Sweet');
    });

    it('leaves out an archived bean and grinder', async () => {
      switchOn(settings.default_last_coffee_parameters, 'bean_type', 'mill');
      beans['bean-a'] = { finished: true, config: { uuid: 'bean-a' } };
      mills['mill-a'] = { finished: true, config: { uuid: 'mill-a' } };
      component.data.bean = 'bean-new';
      component.data.mill = 'mill-new';

      await presetFromLastBrew(source({ bean: 'bean-a', mill: 'mill-a' }));

      expect(component.data.bean).toBe('bean-new');
      expect(component.data.mill).toBe('mill-new');
    });

    it('takes over a bean and grinder still in use', async () => {
      switchOn(settings.default_last_coffee_parameters, 'bean_type', 'mill');
      beans['bean-a'] = { finished: false, config: { uuid: 'bean-a' } };
      mills['mill-a'] = { finished: false, config: { uuid: 'mill-a' } };

      await presetFromLastBrew(source({ bean: 'bean-a', mill: 'mill-a' }));

      expect(component.data.bean).toBe('bean-a');
      expect(component.data.mill).toBe('mill-a');
    });

    it('starts without the graph and the reference graph of the other brew', async () => {
      switchOn(settings.default_last_coffee_parameters, 'grind_size');
      component.data.flow_profile = 'brews/other_flow_profile.json';
      const other = source({ flow_profile: 'brews/other_flow_profile.json' });
      other.reference_flow_profile.type = REFERENCE_GRAPH_TYPE.BREW;
      other.reference_flow_profile.uuid = 'brew-0';

      await presetFromLastBrew(other);

      expect(component.data.flow_profile).toBe('');
      expect(component.data.reference_flow_profile.type).toBe(
        REFERENCE_GRAPH_TYPE.NONE,
      );
    });

    it('presets with the newest brew when presetting is switched on', async () => {
      settings.manage_parameters.set_last_coffee_brew = true;
      switchOn(settings.default_last_coffee_parameters, 'grind_size');
      const older = source({ grind_size: '10' });
      older.config.unix_timestamp = 1000;
      const newest = source({ grind_size: '14' });
      newest.config.unix_timestamp = 2000;
      brews = [older, newest];

      await component['__loadLastBrew']();

      expect(component.data.grind_size).toBe('14');
    });

    it('presets with the newest brew also when an old one was stored in milliseconds', async () => {
      settings.manage_parameters.set_last_coffee_brew = true;
      switchOn(settings.default_last_coffee_parameters, 'grind_size');
      // November 2023 in milliseconds, as old app versions stored it.
      const old = source({ grind_size: '10' });
      old.config.unix_timestamp = 1_700_000_000_000;
      // June 2025 in seconds.
      const newest = source({ grind_size: '14' });
      newest.config.unix_timestamp = 1_750_000_000;
      brews = [old, newest];

      await component['__loadLastBrew']();

      expect(component.data.grind_size).toBe('14');
    });

    it('presets nothing when presetting is switched off', async () => {
      switchOn(settings.default_last_coffee_parameters, 'grind_size');
      brews = [source({ grind_size: '14' })];

      await component['__loadLastBrew']();

      expect(component.data.grind_size).toBe('');
    });
  });

  describe('a field switched out of the form', () => {
    it('is not preset, and is again once it is back in the form', async () => {
      switchOn(settings.default_last_coffee_parameters, 'grind_size', 'note');
      settings.manage_parameters.grind_size = false;

      await presetFromLastBrew(source({}));

      expect(component.data.grind_size).toBe('');
      expect(component.data.note).toBe('Sweet');
      expect(settings.default_last_coffee_parameters.grind_size).toBeTrue();

      settings.manage_parameters.grind_size = true;
      await presetFromLastBrew(source({}));

      expect(component.data.grind_size).toBe('12');
    });

    it('is not repeated', async () => {
      switchOn(settings.repeat_coffee_parameters, 'grind_weight', 'note');
      settings.manage_parameters.grind_weight = false;

      await repeat(source({}));

      expect(component.data.grind_weight).toBe(0);
      expect(component.data.note).toBe('Sweet');
    });

    it('takes no bean when the bean is out of the form', async () => {
      switchOn(settings.default_last_coffee_parameters, 'bean_type');
      settings.manage_parameters.bean_type = false;
      beans['bean-a'] = { finished: false, config: { uuid: 'bean-a' } };
      component.data.bean = 'bean-new';

      await presetFromLastBrew(source({ bean: 'bean-a' }));

      expect(component.data.bean).toBe('bean-new');
    });

    it('follows the form of a preparation with its own parameters', async () => {
      preparation.use_custom_parameters = true;
      preparation.repeat_coffee_parameters.repeat_coffee_active = true;
      switchOn(preparation.repeat_coffee_parameters, 'note', 'grind_size');
      preparation.manage_parameters.note = false;
      settings.manage_parameters.grind_size = false;

      await repeat(source({}));

      expect(component.data.note).toBe('');
      expect(component.data.grind_size).toBe('12');
    });

    it('follows the switches stored by an old preparation', async () => {
      const old = new Preparation();
      old.initializeByObject({
        use_custom_parameters: true,
        style_type: PREPARATION_STYLE_TYPE.POUR_OVER,
        // Stored before the vessel and the note could be switched.
        manage_parameters: { grind_size: true, set_last_coffee_brew: true },
        default_last_coffee_parameters: { grind_size: true, note: true },
        repeat_coffee_parameters: { repeat_coffee_active: false },
      } as unknown as IPreparation);
      component.choosenPreparation = old;
      (component.data.getPreparation as jasmine.Spy).and.returnValue(old);

      await presetFromLastBrew(source({}));

      expect(component.data.grind_size).toBe('12');
      expect(component.data.note).toBe('');
    });

    it('keeps the water of an espresso, which its form hides but whose switch is on', async () => {
      preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
      switchOn(settings.repeat_coffee_parameters, 'brew_quantity');

      await repeat(source({}));

      expect(component.data.brew_quantity).toBe(250);

      settings.manage_parameters.brew_quantity = false;
      component.data.brew_quantity = 0;
      await repeat(source({}));

      expect(component.data.brew_quantity).toBe(0);
    });
  });

  describe('"Brew" at a method', () => {
    let v60: Preparation;
    let chosen: jasmine.Spy;

    beforeEach(() => {
      v60 = new Preparation();
      v60.config.uuid = 'prep-v60';
      allOff(v60.default_last_coffee_parameters);
      v60.manage_parameters.set_last_coffee_brew = false;
      chosen = spyOn(component, 'setChoosenPreparation');
      switchOn(
        settings.default_last_coffee_parameters,
        'grind_size',
        'method_of_preparation',
      );
      const older = source({ method_of_preparation: 'prep-v60' });
      older.config.unix_timestamp = 1000;
      const other = source({ grind_size: '20', method_of_preparation: 'x' });
      other.config.unix_timestamp = 3000;
      const newest = source({
        grind_size: '14',
        method_of_preparation: 'prep-v60',
      });
      newest.config.unix_timestamp = 2000;
      brews = [older, other, newest];
    });

    const brewAt = (method: Preparation) =>
      component['__loadLastBrewOf'](method);

    it('starts with that method only when presetting is switched off', async () => {
      await brewAt(v60);

      expect(component.data.method_of_preparation).toBe('prep-v60');
      expect(chosen).toHaveBeenCalled();
      expect(component.data.grind_size).toBe('');
    });

    it('presets with the last brew of that method when presetting is on at the method', async () => {
      v60.manage_parameters.set_last_coffee_brew = true;
      settings.default_last_coffee_parameters.method_of_preparation = false;

      await brewAt(v60);

      expect(component.data.method_of_preparation).toBe('prep-v60');
      expect(component.data.grind_size).toBe('14');
    });

    it('presets with the last brew of that method when presetting is on in the settings', async () => {
      settings.manage_parameters.set_last_coffee_brew = true;

      await brewAt(v60);

      expect(component.data.grind_size).toBe('14');
    });
    it('presets with the newest brew of that method also when an old one was stored in milliseconds', async () => {
      settings.manage_parameters.set_last_coffee_brew = true;
      const old = source({
        grind_size: '10',
        method_of_preparation: 'prep-v60',
      });
      old.config.unix_timestamp = 1_700_000_000_000;
      const newest = source({
        grind_size: '14',
        method_of_preparation: 'prep-v60',
      });
      newest.config.unix_timestamp = 1_750_000_000;
      brews = [old, newest];

      await brewAt(v60);

      expect(component.data.grind_size).toBe('14');
    });
  });

  describe('repeating a brew', () => {
    it('takes over only the values switched on for repeating', async () => {
      switchOn(settings.repeat_coffee_parameters, 'grind_weight');
      switchOn(settings.default_last_coffee_parameters, 'grind_size');

      await repeat(source({}));

      expect(component.data.grind_weight).toBe(18);
      expect(component.data.grind_size).toBe('');
    });

    it('follows a preparation with its own parameters that repeats', async () => {
      preparation.use_custom_parameters = true;
      preparation.repeat_coffee_parameters.repeat_coffee_active = true;
      switchOn(preparation.repeat_coffee_parameters, 'note');
      switchOn(settings.repeat_coffee_parameters, 'grind_weight');

      await repeat(source({}));

      expect(component.data.note).toBe('Sweet');
      expect(component.data.grind_weight).toBe(0);
    });

    it('follows the settings when the preparation with its own parameters does not repeat', async () => {
      preparation.use_custom_parameters = true;
      preparation.repeat_coffee_parameters.repeat_coffee_active = false;
      switchOn(preparation.repeat_coffee_parameters, 'note');
      switchOn(settings.repeat_coffee_parameters, 'grind_weight');

      await repeat(source({}));

      expect(component.data.note).toBe('');
      expect(component.data.grind_weight).toBe(18);
    });

    it('sets no timer whose field the repeated brew has taken away meanwhile', async () => {
      switchOn(
        settings.manage_parameters,
        'mill_timer',
        'brew_temperature_time',
      );
      switchOn(
        settings.repeat_coffee_parameters,
        'mill_timer',
        'brew_temperature_time',
        'brew_time',
      );
      const timer = () =>
        jasmine.createSpyObj<{ setTime: () => void }>('timer', ['setTime']);
      Object.assign(component, {
        brewMillTimer: timer(),
        brewTemperatureTime: timer(),
        timer: timer(),
      });
      jasmine.clock().install();
      try {
        await repeat(
          source({ mill_timer: 5, brew_temperature_time: 30, brew_time: 28 }),
        );
        // E.g. the grinder of the brew has no timer, so its field goes.
        Object.assign(component, {
          brewMillTimer: undefined,
          brewTemperatureTime: undefined,
          timer: undefined,
        });

        expect(() => jasmine.clock().tick(250)).not.toThrow();
        expect(component.data.mill_timer).toBe(5);
        expect(component.data.brew_temperature_time).toBe(30);
        expect(component.data.brew_time).toBe(28);
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('takes the times into the brew while their fields are not built yet', async () => {
      // The fields below the blocks are built a few frames after the form
      // opens; a field built then starts with the time in the brew.
      settings.brew_milliseconds = true;
      switchOn(
        settings.manage_parameters,
        'mill_timer',
        'brew_temperature_time',
      );
      switchOn(
        settings.repeat_coffee_parameters,
        'mill_timer',
        'brew_temperature_time',
        'brew_time',
      );

      await repeat(
        source({
          mill_timer: 5,
          mill_timer_milliseconds: 100,
          brew_temperature_time: 30,
          brew_temperature_time_milliseconds: 200,
          brew_time: 28,
          brew_time_milliseconds: 300,
        }),
      );

      expect(component.data.mill_timer).toBe(5);
      expect(component.data.mill_timer_milliseconds).toBe(100);
      expect(component.data.brew_temperature_time).toBe(30);
      expect(component.data.brew_temperature_time_milliseconds).toBe(200);
      expect(component.data.brew_time).toBe(28);
      expect(component.data.brew_time_milliseconds).toBe(300);
    });

    it('refreshes the form with the values before the preparation device loads', async () => {
      // The method stays the same, so no signal tells the form; a tick
      // during the device's await found it stale (NG0100).
      switchOn(settings.repeat_coffee_parameters, 'grind_weight');
      let markedWhenDeviceLoads = false;
      Object.assign(component, {
        brewBrewingPreparationDeviceEl: {
          instancePreparationDevice: async () => {
            markedWhenDeviceLoads =
              markForCheck.calls.count() > 0 &&
              component.data.grind_weight === 18;
          },
        },
      });

      await repeat(source({}));

      expect(markedWhenDeviceLoads).toBeTrue();
    });
  });
});
