import { IBeanInformation } from '../../../../interfaces/bean/iBeanInformation';
import { ingestBean } from '../../../../stores/beans/bean.store';
import { BeanPageHarness } from '../../../../test-utils/bean-page-harness';
import { BeanFormComponent } from '../bean-form.component';

/**
 * The origins of a blend in their group and, for the fields switched off, a
 * second time in "More fields": one part removes or copies an origin, the
 * other one shows what is stored of it now.
 */
describe('BeanFormComponent with the price of an origin in "More fields"', () => {
  let harness: BeanPageHarness;
  let page: BeanFormComponent;
  let element: HTMLElement;
  let render: () => Promise<void>;

  beforeEach(async () => {
    harness = new BeanPageHarness();
    await harness.setUp({ BEANS: [] });
  });

  afterEach(() => element.remove());

  /** The page of a blend of `origins`, everything on it unfolded. */
  async function open(origins: Partial<IBeanInformation>[]): Promise<void> {
    ({ page, element, render } = await harness.open({
      bean: ingestBean(
        JSON.stringify({
          name: 'House blend',
          beanMix: 'BLEND',
          config: { uuid: 'blend', unix_timestamp: 1 },
          bean_information: origins,
        }),
      ),
    }));
    await BeanPageHarness.unfold(element, render);
  }

  const price = (index: number) =>
    element.querySelector<HTMLInputElement>(
      `#bean-form-more [id$="-${index}-purchasing_price"] input`,
    );
  const prices = () => [0, 1, 2].map((index) => price(index)?.value);
  const stored = () =>
    page.draft().bean_information.map((origin) => origin.purchasing_price);

  async function type(index: number, text: string): Promise<void> {
    price(index).value = text;
    price(index).dispatchEvent(new Event('input', { bubbles: true }));
    await render();
  }

  /** "Copy origin" or "Remove origin" of the first origin. */
  async function press(action: string): Promise<void> {
    [...element.querySelectorAll<HTMLElement>('.origin .actions button')]
      .find((button) => button.textContent?.trim() === action)
      ?.click();
    await render();
    await BeanPageHarness.unfold(element, render);
  }

  it('shows the price stored for each origin once another one is removed', async () => {
    await open([{ country: 'Brazil' }, { country: 'Kenya' }]);
    await type(0, '5.20');
    await type(1, '3.10');
    expect(prices()).toEqual(['5.20', '3.10', undefined]);

    await press('Remove origin');
    expect(stored()).toEqual([3.1]);
    expect(prices()).toEqual(['3.1', undefined, undefined]);

    // Without its last origin the bean shows an empty one, with no price.
    await press('Remove origin');
    expect(stored()).toEqual([]);
    expect(prices()).toEqual(['', undefined, undefined]);
  });

  it('shows the price stored for each origin once one is copied', async () => {
    await open([{ country: 'Brazil' }, { country: 'Kenya' }]);
    await type(0, '5.20');
    await type(1, '3.10');

    await press('Copy origin');
    expect(stored()).toEqual([5.2, 5.2, 3.1]);
    expect(prices()).toEqual(['5.20', '5.2', '3.1']);
  });

  it('keeps a price as it is typed, also for a bean stored without origins', async () => {
    await open([]);
    for (const text of ['0', '0.', '4.', '4.50']) {
      await type(0, text);
      expect(price(0).value).toBe(text);
    }
    expect(stored()).toEqual([4.5]);
  });
});
