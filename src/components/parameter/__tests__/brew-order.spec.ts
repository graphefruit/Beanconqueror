import { OrderBrewParameter } from '../../../classes/parameter/orderBrewParameter';
import { brewOrderEntries, movedBrewOrder } from '../brew-order';

describe('brew order', () => {
  it('lists the fields of a phase by their number, with their labels', () => {
    const order = new OrderBrewParameter();
    order.while = {
      brew_temperature_time: 3,
      brew_time: 1,
      coffee_blooming_time: 2,
      coffee_first_drip_time: 2,
    };

    expect(brewOrderEntries(order, 'while')).toEqual([
      { key: 'brew_time', label: 'BREW_DATA_TIME' },
      { key: 'coffee_blooming_time', label: 'BREW_DATA_COFFEE_BLOOMING_TIME' },
      {
        key: 'coffee_first_drip_time',
        label: 'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
      },
      { key: 'brew_temperature_time', label: 'BREW_DATA_TEMPERATURE_TIME' },
    ]);
  });

  it('numbers the fields from 0 after a move', () => {
    const entries = brewOrderEntries(new OrderBrewParameter(), 'while');

    expect(movedBrewOrder(entries, 0, 2)).toEqual({
      brew_time: 0,
      coffee_blooming_time: 1,
      brew_temperature_time: 2,
      coffee_first_drip_time: 3,
    });
  });
});
