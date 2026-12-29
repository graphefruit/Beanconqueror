import { Brew } from '../../../../classes/brew/brew';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { planOfForm, type FormOfPlan } from '../plan-of-form';

/** What the brew session asks the old form, at any time. */
describe('planOfForm', () => {
  let data: Brew;
  let form: { -readonly [Field in keyof FormOfPlan]: FormOfPlan[Field] };

  beforeEach(() => {
    data = new Brew();
    data.grind_weight = 18;
    form = {
      data: () => data,
      style: () => PREPARATION_STYLE_TYPE.ESPRESSO,
      choice: () => undefined,
      typedBeverage: () => 36,
      oneOfTwoCups: () => true,
      showsBloom: () => true,
      showsFirstDrip: () => true,
      findsFirstDrip: () => true,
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

  it('wants a time that a tap takes also where one stands, as from the last brew', () => {
    const { wants } = planOfForm(form);
    data.coffee_blooming_time = 30;
    data.coffee_first_drip_time = 7;
    form.findsFirstDrip = () => false;

    expect([wants.bloom, wants.firstDrip]).toEqual([true, true]);
  });

  it('has the scale find a first drip only where none stands', () => {
    const { wants } = planOfForm(form);
    data.coffee_first_drip_time = 7;
    expect(wants.firstDrip).toBeFalse();
    data.coffee_first_drip_time = 0;
    expect(wants.firstDrip).toBeTrue();
  });

  it('wants no time whose field is not shown', () => {
    form.showsBloom = () => false;
    form.showsFirstDrip = () => false;
    const { wants } = planOfForm(form);
    expect([wants.bloom, wants.firstDrip]).toEqual([false, false]);
  });
});
