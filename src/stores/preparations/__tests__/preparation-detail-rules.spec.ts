import { buildEquipmentUsage } from '../../brews/brew-usage.store';
import {
  detailTools,
  lastSuccess,
  ownFieldCount,
  preparationUsageFacts,
  showsNote,
} from '../preparation-detail-rules';
import { storedBrew, storedPreparation } from './preparation-fixtures';

const BREWS = [
  storedBrew('b1', 100, { rating: 3, grind_weight: 15, bean: 'kenia' }),
  storedBrew('b2', 300, { rating: 4.5, grind_weight: 15, bean: 'kenia' }),
  storedBrew('b3', 200, { rating: 5, grind_weight: 16, bean: 'brazil' }),
  storedBrew('b4', 400, { rating: 0, grind_weight: 15, bean: 'kenia' }),
];

describe('preparationUsageFacts', () => {
  it('sums up brews, beans, grams and the mean of the rated brews', () => {
    const usage = buildEquipmentUsage(BREWS, 'method_of_preparation').get('p1');

    expect(preparationUsageFacts(usage, BREWS)).toEqual({
      brews: 4,
      lastAt: 400,
      beans: 2,
      grams: 61,
      meanRating: 4.2,
    });
  });

  it('has nothing to say for a method without brews', () => {
    expect(preparationUsageFacts(undefined, [])).toEqual({
      brews: 0,
      lastAt: undefined,
      beans: 0,
      grams: 0,
      meanRating: undefined,
    });
  });
});

describe('lastSuccess', () => {
  it('is the newest brew rated from four of five stars on', () => {
    expect(lastSuccess(BREWS, 5)?.config).toEqual({
      uuid: 'b2',
      unix_timestamp: 300,
    });
  });

  it('scales the bar with the rating of the settings', () => {
    expect(lastSuccess(BREWS, 10)).toBeUndefined();
    expect(lastSuccess([storedBrew('x', 1, { rating: 8 })], 10)).toBeDefined();
    expect(lastSuccess([storedBrew('x', 1, { rating: 5.6 })], 7)).toBeDefined();
  });

  it('is none without a brew rated so', () => {
    expect(
      lastSuccess([storedBrew('x', 1, { rating: 3.9 }), 'damaged'], 5),
    ).toBeUndefined();
  });
});

describe('detailTools', () => {
  it('lists the current tools with their brews', () => {
    const preparation = storedPreparation('p1', {
      tools: [
        {
          name: 'Paper',
          archived: false,
          config: { uuid: 't1', unix_timestamp: 1 },
        },
        {
          name: 'Old',
          archived: true,
          config: { uuid: 't2', unix_timestamp: 1 },
        },
        {
          name: 'Melodrip',
          archived: false,
          config: { uuid: 't3', unix_timestamp: 1 },
        },
      ],
    });

    expect(detailTools(preparation, new Map([['t1', 1270]]))).toEqual([
      { uuid: 't1', name: 'Paper', brews: 1270 },
      { uuid: 't3', name: 'Melodrip', brews: 0 },
    ]);
  });
});

describe('showsNote and ownFieldCount', () => {
  it('shows a note only with text', () => {
    expect(showsNote({ note: ' \n ' })).toBeFalse();
    expect(showsNote({ note: 'Rinse the paper' })).toBeTrue();
  });

  it('counts the own fields of the form, none for a method that follows the template', () => {
    const own = storedPreparation('p1', { use_custom_parameters: true });
    const template = storedPreparation('p2', { use_custom_parameters: false });
    const on = Object.entries(own.manage_parameters).filter(
      ([key, value]) =>
        value && key !== 'bean_type' && key !== 'method_of_preparation',
    ).length;

    expect(ownFieldCount(own)).toBe(on);
    expect(ownFieldCount(template)).toBeUndefined();
  });
});
