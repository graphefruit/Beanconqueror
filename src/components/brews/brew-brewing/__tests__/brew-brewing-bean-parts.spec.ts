import { DestroyRef, Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import { BeanModalSelectComponent } from '../../../../app/beans/bean-modal-select/bean-modal-select.component';
import {
  linkScale,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import { Bean } from '../../../../classes/bean/bean';
import { Brew } from '../../../../classes/brew/brew';
import { Settings } from '../../../../classes/settings/settings';
import { IBean } from '../../../../interfaces/bean/iBean';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { NO_SCALE_TAKES } from '../../../../stores/brews/brew-bean-scale-rules';
import { prefillIndex } from '../../../../stores/brews/brew-prefill-index';
import { BeanPartScaleHint } from '../../brew-bean-parts/brew-bean-parts.component';
import { BrewBrewingComponent } from '../brew-brewing.component';

/** Every path of the brew form that writes the bean or the dose. */
describe('BrewBrewingComponent with several beans', () => {
  let data: Brew;
  let said: string[];
  let log: jasmine.Spy;
  let weight: number;
  let scale: SayingScale;
  let link: ReturnType<typeof linkScale>;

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
      settings: { language: 'en' } as Settings,
      feedback: {
        weightTaken: (grams: number, into = 'one bean') =>
          said.push(`${into} ${grams}`),
      },
      translate: { instant: (key: string) => key } as TranslateService,
      uiLog: { log },
      getActualBluetoothWeight: () => weight,
      checkChanges: () => undefined,
      changeDetectorRef: { markForCheck: () => undefined },
      injector: TestBed.inject(Injector),
      beanWeightInShown: () => false,
      modalController: {},
      bleManager: { getScale: () => scale },
      destroyRef: TestBed.inject(DestroyRef),
      session: () => ({
        parts: { scaleLink: link.link },
        progress: { tell: () => undefined },
      }),
      beanScaleTakes: {
        grind_weight: NO_SCALE_TAKES,
        bean_weight_in: NO_SCALE_TAKES,
      },
      ...fields,
    }) as BrewBrewingComponent;
  }

  beforeEach(() => {
    data = brewWithTwoBeans();
    said = [];
    log = jasmine.createSpy('log');
    weight = 7.3;
    scale = new SayingScale();
    link = linkScale(scale);
  });

  afterEach(() => link.link.dispose());

  function takePart(form: BrewBrewingComponent, index: number, shows: number) {
    weight = shows;
    form.bluetoothScaleSetPartWeight({
      index,
      key: 'grind_weight',
      name: `Bean ${index + 1}`,
    });
  }

  function hint(form: BrewBrewingComponent) {
    return (form as unknown as { beanScaleHint: BeanPartScaleHint })
      .beanScaleHint;
  }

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

  it('takes and says dose and bean weight of a single bean', () => {
    data.bean_parts = [];
    const form = component();

    weight = 18.27;
    form.bluetoothScaleSetGrindWeight();
    weight = 18.3;
    form.bluetoothScaleSetBeanWeightIn();

    expect([data.grind_weight, data.bean_weight_in]).toEqual([18.27, 18.3]);
    expect(said).toEqual(['one bean 18.27', 'one bean 18.3']);
  });

  describe('taking one bean of several from the scale', () => {
    beforeEach(() => {
      data.bean_parts = [
        { bean: 'A', grind_weight: 0 },
        { bean: 'B', grind_weight: 0 },
      ];
    });

    it('takes off what the bean before left in the cup, says the bean and adds up the total', () => {
      const form = component();

      takePart(form, 0, 9);
      takePart(form, 1, 18);

      expect(data.bean_parts).toEqual([
        { bean: 'A', grind_weight: 9 },
        { bean: 'B', grind_weight: 9 },
      ]);
      expect(data.grind_weight).toBe(18);
      expect(said).toEqual(['Bean 1: 9', 'Bean 2: 9']);
      expect(hint(form)).toEqual(
        jasmine.objectContaining({ part: 1, key: 'grind_weight', grams: 9 }),
      );
      expect(hint(form).take.note).toBe('MINUS');
    });

    it('takes off a bean taken from the scale before the second bean was added', async () => {
      data = new Brew();
      data.bean = 'A';
      spyOn(BeanModalSelectComponent, 'chooseOne').and.resolveTo('B');
      const form = component();
      weight = 9;
      form.bluetoothScaleSetGrindWeight();
      await form.useAnotherBean();

      takePart(form, 1, 18);

      expect(data.bean_parts).toEqual([
        { bean: 'A', grind_weight: 9 },
        { bean: 'B', grind_weight: 9 },
      ]);
    });

    it('keeps the weight of a bean under beans weighed after it, and says so', () => {
      const form = component();
      takePart(form, 0, 9);
      takePart(form, 1, 18);
      said = [];

      takePart(form, 0, 18);

      expect(data.bean_parts[0].grind_weight).toBe(9);
      expect(said).toEqual([]);
      expect(hint(form)).toEqual(
        jasmine.objectContaining({ part: 0, grams: 9 }),
      );
      expect(hint(form).take.note).toBe('UNDER_LATER');
    });

    it('counts from 0 once the scale showed less in between', () => {
      const form = component();
      takePart(form, 0, 9);
      scale.weigh(0);

      takePart(form, 1, 12);

      expect(data.bean_parts[1].grind_weight).toBe(12);
    });

    it('counts from 0 once the scale is connected anew, as it may have tared itself', () => {
      const form = component();
      takePart(form, 0, 9);
      scale = new SayingScale();
      link.connect(scale);

      takePart(form, 1, 9);

      expect(data.bean_parts[1].grind_weight).toBe(9);
      expect(hint(form).take.note).toBe('FROM_ZERO');
    });

    it('starts the next bean from 0 once the app tared the scale', () => {
      // Its 0 g can come later.
      const form = component();
      takePart(form, 0, 9);

      (form as unknown as { scaleTared(by: 'app'): void }).scaleTared('app');
      takePart(form, 1, 18);

      expect(data.bean_parts[1].grind_weight).toBe(18);
    });

    it('moves what the scale gave the later beans up once a bean is removed', () => {
      data.bean_parts = [
        { bean: 'A', grind_weight: 0 },
        { bean: 'B', grind_weight: 0 },
        { bean: 'C', grind_weight: 0 },
      ];
      const form = component();
      takePart(form, 0, 9);
      takePart(form, 1, 18);

      form.beanPartRemoved(0);
      form.beanPartsChanged(data.bean_parts.slice(1));
      takePart(form, 0, 18.5);

      expect(data.bean_parts).toEqual([
        { bean: 'B', grind_weight: 9.5 },
        { bean: 'C', grind_weight: 0 },
      ]);
      expect(hint(form).part).toBe(0);
    });
  });

  it('focuses the dose where the beans were once one is left and the bean is not shown', async () => {
    const setFocus = jasmine.createSpy('setFocus').and.resolveTo();
    const form = component({
      beanPartsPlace: () => 'grind_weight',
      grindWeightInput: () => ({ nativeElement: { setFocus } }),
      beanWeightInInput: () => undefined,
    });

    await (form as unknown as { focusBean: () => Promise<void> }).focusBean();

    expect(setFocus).toHaveBeenCalled();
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
        preparations: () => [],
        millStore: { entries: () => [] },
        prefill: { index: () => prefillIndex([]) },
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
