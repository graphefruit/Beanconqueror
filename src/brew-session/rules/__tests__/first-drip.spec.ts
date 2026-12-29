import filterBrew from '../../__tests__/recordings/filter.json';
import gap from '../../__tests__/recordings/gap.json';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { firstDripReached, firstDripTime } from '../first-drip';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

describe('firstDripReached', () => {
  const due = {
    style: ESPRESSO,
    weight: 0.5,
    threshold: 0.5,
    seconds: 4,
    wanted: () => true,
    baristamode: false,
  };

  it('is so once an espresso weighs the threshold and still wants its first drip', () => {
    expect(firstDripReached(due)).toBeTrue();
    expect(firstDripReached({ ...due, weight: 0.4 })).toBeFalse();
  });

  it('is not so within the first second, in which the scale may still report the cup', () => {
    expect(firstDripReached({ ...due, weight: 150, seconds: 0 })).toBeFalse();
    expect(firstDripReached({ ...due, seconds: 1 })).toBeTrue();
  });

  it('is not so for a filter brew, in the barista mode or where the brew wants none', () => {
    expect(firstDripReached({ ...due, style: POUR_OVER })).toBeFalse();
    expect(firstDripReached({ ...due, baristamode: true })).toBeFalse();
    expect(firstDripReached({ ...due, wanted: () => false })).toBeFalse();
  });

  it('asks the brew only once the weight is there, as that runs with every reading', () => {
    const wanted = jasmine.createSpy('wanted').and.returnValue(true);
    firstDripReached({ ...due, weight: 0.4, wanted });
    firstDripReached({ ...due, seconds: 0, wanted });
    expect(wanted).not.toHaveBeenCalled();
  });

  it('finds the first drip of a recorded espresso, and none of a pour-over', () => {
    const drip = (readings: number[][], style: PREPARATION_STYLE_TYPE) =>
      readings.find(([ms, weight]) =>
        firstDripReached({
          ...due,
          style,
          weight,
          threshold: 0.1,
          seconds: Math.floor(ms / 1000),
        }),
      )?.[0];
    expect(drip(gap.readings, ESPRESSO)).toBe(6360);
    expect(drip(filterBrew.readings, POUR_OVER)).toBeUndefined();
  });
});

describe('firstDripTime', () => {
  it('is the time of the clock from its first second on', () => {
    const time = { seconds: 7, milliseconds: 250 };
    expect(firstDripTime(time)).toEqual(time);
  });

  it('is the end of the first second for a tap within it, as 0 stands for none', () => {
    expect(firstDripTime({ seconds: 0, milliseconds: 400 })).toEqual({
      seconds: 1,
      milliseconds: 0,
    });
  });
});
