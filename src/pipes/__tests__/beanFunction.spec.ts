import { Bean } from '../../classes/bean/bean';
import { GreenBean } from '../../classes/green-bean/green-bean';
import { BEAN_FUNCTION_PIPE_ENUM } from '../../enums/beans/beanFunctionPipe';
import { BeanFunction } from '../bean/beanFunction';

describe('BeanFunction pipe', () => {
  const pipe = new BeanFunction();

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 0, 20, 12));
  });

  afterEach(() => {
    jasmine.clock().uninstall();
  });

  it('tells the age of a bean in days', () => {
    const bean = new Bean();
    bean.roastingDate = new Date(2026, 0, 10, 18).toISOString();

    expect(pipe.transform(bean, BEAN_FUNCTION_PIPE_ENUM.BEAN_AGE_IN_DAYS)).toBe(
      10,
    );
  });

  it('tells whether a bean has photos', () => {
    const bean = new Bean();

    expect(pipe.transform(bean, BEAN_FUNCTION_PIPE_ENUM.HAS_PHOTOS)).toBe(
      false,
    );
    bean.attachments = ['photo.jpg'];
    expect(pipe.transform(bean, BEAN_FUNCTION_PIPE_ENUM.HAS_PHOTOS)).toBe(true);
  });

  it('tells a frozen bean from a thawed one', () => {
    const bean = new Bean();
    bean.frozenDate = new Date(2026, 0, 12).toISOString();

    expect(pipe.transform(bean, BEAN_FUNCTION_PIPE_ENUM.IS_FROZEN)).toBe(true);
    expect(pipe.transform(bean, BEAN_FUNCTION_PIPE_ENUM.IS_UNFROZEN)).toBe(
      false,
    );
    bean.unfrozenDate = new Date(2026, 0, 15).toISOString();
    expect(pipe.transform(bean, BEAN_FUNCTION_PIPE_ENUM.IS_FROZEN)).toBe(false);
    expect(pipe.transform(bean, BEAN_FUNCTION_PIPE_ENUM.IS_UNFROZEN)).toBe(
      true,
    );
  });

  it('answers nothing for what is not a roasted bean', () => {
    const ask = BEAN_FUNCTION_PIPE_ENUM.HAS_PHOTOS;

    expect(pipe.transform(undefined, ask)).toBeUndefined();
    expect(
      pipe.transform(new GreenBean() as unknown as Bean, ask),
    ).toBeUndefined();
  });
});
