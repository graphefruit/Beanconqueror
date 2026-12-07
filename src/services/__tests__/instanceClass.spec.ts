import { InstanceClass } from '../instanceClass';

// Code outside Angular, e.g. the bean mapper, fetches UIFileHelper this way.
describe('InstanceClass', () => {
  const store = InstanceClass as unknown as { instance: unknown };
  let instance: unknown;

  beforeEach(() => {
    instance = InstanceClass.getInstance();
    store.instance = undefined;
  });

  afterEach(() => {
    store.instance = instance;
  });

  it('hands out the first instance made, later ones do not replace it', () => {
    class Helper extends InstanceClass {}
    expect(Helper.getInstance()).toBeUndefined();

    const first = new Helper();
    new Helper();

    expect(Helper.getInstance()).toBe(first);
  });
});
