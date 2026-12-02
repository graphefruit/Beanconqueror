import { UIHelper } from '../../../../services/uiHelper';
import { BrewBeverageQuantityCalculatorComponent } from '../brew-beverage-quantity-calculator.component';

/**
 * The beverage quantity calculator: the weight of the full vessel minus the
 * weight of the empty vessel is what is in the cup.
 */
describe('Beverage quantity calculator', () => {
  let component: BrewBeverageQuantityCalculatorComponent;
  let dismiss: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss');
    component = Object.assign(
      Object.create(BrewBeverageQuantityCalculatorComponent.prototype),
      {
        modalController: { dismiss },
        uiHelper: Object.create(UIHelper.prototype),
        totalWeight: 0,
        vesselWeight: 0,
        calculatedWeight: 0,
      },
    );
  });

  function calculate(total: number, vessel: number): number {
    component.totalWeight = total;
    component.vesselWeight = vessel;
    component.calculateWeight();
    return component.calculatedWeight;
  }

  async function takenOver(): Promise<number> {
    await component.setBrewBeverage();
    return (
      dismiss.calls.mostRecent().args[0] as { brew_beverage_quantity: number }
    ).brew_beverage_quantity;
  }

  it('subtracts the vessel weight from the total weight, to one decimal', () => {
    expect(calculate(356.43, 320)).toBe(36.4);
    expect(calculate(450, 212.25)).toBe(237.8);
  });

  it('takes the total weight without a vessel weight', () => {
    expect(calculate(36.5, 0)).toBe(36.5);
  });

  it('hands the calculated quantity to the brew form', async () => {
    calculate(356.4, 320);

    expect(await takenOver()).toBe(36.4);
  });

  it('hands 0 for a total weight below the vessel weight', async () => {
    calculate(300, 320);

    expect(await takenOver()).toBe(0);
  });

  it('hands no quantity back when closed without taking it', () => {
    component.dismiss();

    expect(dismiss.calls.mostRecent().args[0]).toEqual({ dismissed: true });
  });
});
