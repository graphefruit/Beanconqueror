import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { freezeRest } from '../../../stores/beans/bean-freeze-rules';
import { buildBeanUsage } from '../../../stores/beans/bean-usage.store';
import { UIBrewHelper } from '../../uiBrewHelper';

function bean(uuid: string, weight: number): Bean {
  const entry = new Bean();
  entry.config.uuid = uuid;
  entry.weight = weight;
  return entry;
}

function brew(beanUuid: string, beanWeightIn: number, grindWeight = 0): Brew {
  const entry = new Brew();
  entry.bean = beanUuid;
  entry.bean_weight_in = beanWeightIn;
  entry.grind_weight = grindWeight;
  // Resolves the bag the way a stored brew does.
  entry.getBean = () => bean(beanUuid, 0);
  return entry;
}

// An instance with only the fields the tested method reads.
function withFields<T extends object>(
  type: { prototype: T },
  fields: object,
): T {
  return Object.assign(Object.create(type.prototype) as T, fields);
}

describe('used bean weight of a single bag', () => {
  // 'open' used 18 + 17 (grind weight, no dose) + 18.5 = 53.5
  const brews = [
    brew('open', 18),
    brew('other', 30),
    brew('open', 0, 17),
    brew('open', 18.5),
    brew('deleted', 100),
  ];

  it('is shown on the bean card and in the bean selection', () => {
    expect(buildBeanUsage(brews).get('open')?.grams).toBe(53.5);
  });

  it('is used to freeze the rest of the bag', () => {
    expect(freezeRest(250, buildBeanUsage(brews).get('open').grams)).toBe(
      196.5,
    );
  });

  it('marks a bag as consumed from five grams left', async () => {
    const archiveEmpty = jasmine.createSpy('archiveEmpty').and.resolveTo(true);
    const helper = withFields(UIBrewHelper, {
      uiBrewStorage: { getRawEntries: () => brews },
      injector: { get: () => ({ archiveEmpty }) },
    });
    const consumed = bean('open', 58.5);

    for (const bag of [consumed, bean('open', 58.6), bean('open', 0)]) {
      await helper.checkIfBeanPackageIsConsumedTriggerMessageAndArchive(bag);
    }

    expect(archiveEmpty).toHaveBeenCalledOnceWith(consumed, 5);
  });
});
