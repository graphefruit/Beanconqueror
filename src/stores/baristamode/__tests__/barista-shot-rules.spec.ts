import { Shot } from '../../../brew-session/brew-session';
import { BrewFlow, IBrewByWeight } from '../../../classes/brew/brewFlow';
import { shotOf } from '../../../test-utils/stand-in-session';
import { ShotAtItsEnd, shotFields } from '../barista-shot-rules';

const END: ShotAtItsEnd = { preparation: 'machine', water: 41.5, away: [] };

/** 36.2 g in 27.3 s with the first program, which stops at 36 g. */
const SHOT: Shot = shotOf({
  measured: { time: { seconds: 27, milliseconds: 300 }, beverage: 36.2 },
  program: 'P1',
  target: { grams: 36, by: 'machine' },
});

describe('What a barista shot is stored with', () => {
  it('comes from the shot, and from its machine', () => {
    expect(shotFields(SHOT, END)).toEqual({
      brew_time: 27,
      brew_time_milliseconds: 300,
      brew_beverage_quantity: 36.2,
      desired_beverage_quantity: 36,
      stopped_by_weight: false,
      pressure_profile: 'P1',
      brew_temperature: 0,
      water_volume_intake: 41.5,
      method_of_preparation: 'machine',
    });
  });

  it('is empty where nobody has measured or chosen anything', () => {
    expect(shotFields(shotOf(), { ...END, water: 0 })).toEqual({
      brew_time: 0,
      brew_time_milliseconds: 0,
      brew_beverage_quantity: 0,
      desired_beverage_quantity: 0,
      stopped_by_weight: false,
      pressure_profile: '',
      brew_temperature: 0,
      water_volume_intake: 0,
      method_of_preparation: 'machine',
    });
  });

  it('has the temperature where the machine has told it', () => {
    const measured = { ...SHOT.measured, temperature: 93 };
    expect(shotFields({ ...SHOT, measured }, END).brew_temperature).toBe(93);
  });

  /** With each weight: whether it was enough, and the target. */
  const STOPS: readonly {
    readonly name: string;
    readonly frames: readonly (readonly [isEnough: boolean, target: number])[];
    readonly isStopped: boolean;
  }[] = [
    { name: 'no weight was enough', frames: [[false, 36]], isStopped: false },
    {
      name: 'a weight was enough',
      frames: [
        [false, 36],
        [true, 36],
        [true, 36],
      ],
      isStopped: true,
    },
    {
      name: 'every weight was enough, as it had no target',
      frames: [[true, 0]],
      isStopped: false,
    },
  ];
  for (const { name, frames, isStopped } of STOPS) {
    it(`says ${isStopped ? '' : 'not '}that its weight has stopped it where ${name}`, () => {
      const flow = new BrewFlow();
      flow.brewbyweight = frames.map(
        ([calc_exceeds_weight, target_weight]) =>
          ({ calc_exceeds_weight, target_weight }) as IBrewByWeight,
      );
      expect(shotFields({ ...SHOT, flow }, END).stopped_by_weight).toBe(
        isStopped,
      );
    });
  }

  it('has the last weight that came where the scale was gone by the end', () => {
    expect(
      shotFields(SHOT, { ...END, away: ['scale'] }).brew_beverage_quantity,
    ).toBe(36.2);
  });
});
