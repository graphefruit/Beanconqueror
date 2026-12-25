import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { planOfForm, type FormOfPlan } from '../plan-of-form';

/** What the brew session asks the old form, at any time. */
describe('planOfForm', () => {
  let data: Brew;
  let settings: Settings;
  let form: { -readonly [Field in keyof FormOfPlan]: FormOfPlan[Field] };

  beforeEach(() => {
    data = new Brew();
    data.grind_weight = 18;
    settings = new Settings();
    settings.manage_parameters.coffee_blooming_time = true;
    settings.manage_parameters.coffee_first_drip_time = true;
    const preparation = new Preparation();
    spyOn(data, 'getPreparation').and.returnValue(preparation);
    form = {
      data: () => data,
      settings: () => settings,
      style: () => PREPARATION_STYLE_TYPE.ESPRESSO,
      choice: () => undefined,
      typedBeverage: () => 36,
      oneOfTwoCups: () => true,
    };
  });

  it('says what stands in the form', () => {
    const plan = planOfForm(form);

    expect({ ...plan, wants: { ...plan.wants } }).toEqual({
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
      choice: undefined,
      dose: 18,
      beverage: 36,
      oneOfTwoCups: true,
      wants: { bloom: true, firstDrip: true },
    });
  });

  it('says what stands there now, not what stood there as it was made', () => {
    const plan = planOfForm(form);

    data.grind_weight = 20;
    form.style = () => PREPARATION_STYLE_TYPE.POUR_OVER;

    expect(plan.dose).toBe(20);
    expect(plan.style).toBe(PREPARATION_STYLE_TYPE.POUR_OVER);
  });

  it('wants no time that is entered by now, and none whose field is not shown', () => {
    const { wants } = planOfForm(form);

    data.coffee_first_drip_time = 7;
    settings.manage_parameters.coffee_blooming_time = false;

    expect([wants.bloom, wants.firstDrip]).toEqual([false, false]);
  });
});
