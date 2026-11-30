import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import { BeanModalSelectComponent } from '../../../../app/beans/bean-modal-select/bean-modal-select.component';
import { Bean } from '../../../../classes/bean/bean';
import { Brew } from '../../../../classes/brew/brew';
import { Settings } from '../../../../classes/settings/settings';
import { IBean } from '../../../../interfaces/bean/iBean';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { BrewBrewingComponent } from '../brew-brewing.component';

/** Every path of the brew form that writes the bean or the dose. */
describe('BrewBrewingComponent with several beans', () => {
  let data: Brew;
  let said: string[];
  let log: jasmine.Spy;
  let weight: number;

  function brewWithTwoBeans(): Brew {
    const brew = new Brew();
    brew.bean = 'A';
    brew.grind_weight = 18;
    brew.bean_parts = [
      { bean: 'A', grind_weight: 9 },
      { bean: 'B', grind_weight: 9 },
    ];
    return brew;
  }

  function component(
    fields: Record<string, unknown> = {},
  ): BrewBrewingComponent {
    return Object.assign(Object.create(BrewBrewingComponent.prototype), {
      data,
      settings: {
        text_to_speech_active: true,
        text_to_speech_whole_grams: false,
        language: 'en',
      } as Settings,
      textToSpeech: { speakInFull: (_text: string) => said.push(_text) },
      translate: { instant: (key: string) => key } as TranslateService,
      uiLog: { log },
      getActualBluetoothWeight: () => weight,
      checkChanges: () => undefined,
      injector: TestBed.inject(Injector),
      beanWeightInShown: () => false,
      modalController: {},
      ...fields,
    }) as BrewBrewingComponent;
  }

  beforeEach(() => {
    data = brewWithTwoBeans();
    said = [];
    log = jasmine.createSpy('log');
    weight = 7.3;
  });

  it('takes no whole dose or bean weight from the scale for several beans', () => {
    const form = component();

    form.bluetoothScaleSetGrindWeight();
    form.bluetoothScaleSetBeanWeightIn();

    expect(data.grind_weight).toBe(18);
    expect(data.bean_weight_in).toBe(0);
    expect(data.bean_parts).toEqual(brewWithTwoBeans().bean_parts);
    expect(said).toEqual([]);
    expect(log).toHaveBeenCalledTimes(2);
  });

  it('takes the weight of one bean from the scale, says it with the bean and adds up the total', () => {
    component().bluetoothScaleSetPartWeight({
      index: 1,
      key: 'grind_weight',
      name: 'Kenya',
    });

    expect(data.bean_parts).toEqual([
      { bean: 'A', grind_weight: 9 },
      { bean: 'B', grind_weight: 7.3 },
    ]);
    expect(data.grind_weight).toBe(16.3);
    expect(data.bean).toBe('A');
    expect(said).toEqual(['Kenya: 7.3']);
  });

  it('still takes the whole dose from the scale for a single bean', () => {
    data = new Brew();

    component().bluetoothScaleSetGrindWeight();

    expect(data.grind_weight).toBe(7.3);
    expect(log).not.toHaveBeenCalled();
  });

  it('uses a second bean, offered without the first, and focuses it', async () => {
    data = new Brew();
    data.bean = 'A';
    data.grind_weight = 18;
    const choose = spyOn(BeanModalSelectComponent, 'chooseOne').and.resolveTo(
      'B',
    );
    const form = component();

    await form.useAnotherBean();

    expect(choose.calls.mostRecent().args.slice(1)).toEqual([[], ['A']]);
    expect(data.bean_parts).toEqual([
      { bean: 'A', grind_weight: 18 },
      { bean: 'B', grind_weight: 0 },
    ]);
    expect(data.grind_weight).toBe(18);
    expect(
      (form as unknown as { beanPartToFocus: number }).beanPartToFocus,
    ).toBe(1);
  });

  it('stays with one bean when no second is chosen', async () => {
    data = new Brew();
    data.bean = 'A';
    spyOn(BeanModalSelectComponent, 'chooseOne').and.resolveTo(undefined);

    await component().useAnotherBean();

    expect(data.bean_parts).toBeUndefined();
    expect(data.bean).toBe('A');
  });

  it('is a single bean again when one part is left, with its dose', () => {
    component().beanPartsChanged([{ bean: 'B', grind_weight: 9 }]);

    expect('bean_parts' in data).toBeFalse();
    expect(data.bean).toBe('B');
    expect(data.grind_weight).toBe(9);
  });

  it('brews the preset bean alone, with the dose of the brew before', () => {
    const preset = new Bean();
    preset.config.uuid = 'P';

    component({ beanPreset: preset }).applyBeanPreset();

    expect(data.bean_parts).toBeUndefined();
    expect(data.bean).toBe('P');
    expect(data.grind_weight).toBe(18);
  });

  describe('starting from an earlier brew', () => {
    let beans: Record<string, Partial<IBean>>;

    function loading(): BrewBrewingComponent {
      const settings = new Settings();
      return component({
        settings,
        getPreparation: () => ({ use_custom_parameters: false }),
        uiPreparationStorage: { getByUUID: () => undefined },
        uiMillStorage: { getByUUID: () => undefined },
        uiBeanStorage: {
          getByUUID: (_uuid: string) => beans[_uuid],
        },
      });
    }

    beforeEach(() => {
      spyOn(UISettingsStorage, 'getInstance').and.returnValue({
        getSettings: () => new Settings(),
      } as UISettingsStorage);
      beans = {
        A: { config: { uuid: 'A' } as IBean['config'], finished: false },
        B: { config: { uuid: 'B' } as IBean['config'], finished: true },
      };
      data = new Brew();
    });

    function load(form: BrewBrewingComponent, template: boolean) {
      return (
        form as unknown as {
          __loadBrew: (_brew: Brew, _template: boolean) => Promise<void>;
        }
      ).__loadBrew(brewWithTwoBeans(), template);
    }

    it('repeats only the open bean of a template, with the whole dose, when the other is archived', async () => {
      await load(loading(), true);

      expect(data.bean_parts).toBeUndefined();
      expect(data.bean).toBe('A');
      expect(data.grind_weight).toBe(18);
    });

    it('takes the second bean when the first one is archived', async () => {
      beans.A.finished = true;
      beans.B.finished = false;

      await load(loading(), true);

      expect(data.bean_parts).toBeUndefined();
      expect(data.bean).toBe('B');
      expect(data.grind_weight).toBe(18);
    });

    it('repeats every bean of a template when only the bean is repeated', async () => {
      const form = loading();
      form.settings.repeat_coffee_parameters.bean_type = true;
      form.settings.repeat_coffee_parameters.grind_weight = false;
      form.settings.repeat_coffee_parameters.bean_weight_in = false;
      beans.B.finished = false;

      await load(form, true);

      expect(data.bean_parts).toEqual([
        { bean: 'A', grind_weight: 0 },
        { bean: 'B', grind_weight: 0 },
      ]);
      expect(data.bean).toBe('A');
      expect(data.grind_weight).toBe(0);
    });

    it('takes every open bean with its dose as last used values', async () => {
      const form = loading();
      form.settings.default_last_coffee_parameters.bean_type = true;
      form.settings.default_last_coffee_parameters.grind_weight = true;
      beans.B.finished = false;

      await load(form, false);

      expect(data.bean_parts).toEqual([
        { bean: 'A', grind_weight: 9 },
        { bean: 'B', grind_weight: 9 },
      ]);
      expect(data.bean).toBe('A');
      expect(data.grind_weight).toBe(18);
    });

    it('takes only the open bean and the whole dose as last used values when the other is archived', async () => {
      const form = loading();
      form.settings.default_last_coffee_parameters.bean_type = true;
      form.settings.default_last_coffee_parameters.grind_weight = true;

      await load(form, false);

      expect(data.bean_parts).toBeUndefined();
      expect(data.bean).toBe('A');
      expect(data.grind_weight).toBe(18);
    });

    it('takes no bean as last used values when the bean is not taken over', async () => {
      const form = loading();
      form.settings.default_last_coffee_parameters.bean_type = false;
      form.settings.default_last_coffee_parameters.grind_weight = true;
      beans.B.finished = false;

      await load(form, false);

      expect(data.bean_parts).toBeUndefined();
      expect(data.bean).toBe('');
      expect(data.grind_weight).toBe(18);
    });
  });
});
