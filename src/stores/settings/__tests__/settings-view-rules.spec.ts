import { Settings } from '../../../classes/settings/settings';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { ratingAsStars } from '../rating-as-stars';
import { withPatch } from '../settings-rules';
import {
  msDigitsOf,
  OFF_STEPPERS,
  offStepperPatch,
  offStepperState,
  offStepperStates,
  RATING_SCALES,
  ratingBounds,
  ratingDisplay,
  ratingPatch,
  ratingsAbove,
  ratingSample,
  ratingScaleOf,
  scaleTimerOnOpen,
  scaleTimerOnOpenPatch,
  startAxes,
  timeDecimalsOf,
  timeDecimalsPatch,
  withStartAxes,
} from '../settings-view-rules';

function plain(fields: Partial<ISettings> = {}): ISettings {
  return JSON.parse(
    JSON.stringify(Object.assign(new Settings(), fields)),
  ) as ISettings;
}

function brew(at: number, fields: Record<string, unknown>): unknown {
  return { config: { unix_timestamp: at }, ...fields };
}

describe('settings view rules', () => {
  describe('rating scale', () => {
    it('names the scale a stored maximum and step make up', () => {
      expect(ratingScaleOf({ max: 5, step: 1 })).toBe('stars5');
      expect(ratingScaleOf({ max: 5, step: 0.5 })).toBe('stars5Half');
      expect(ratingScaleOf({ max: 10, step: 1 })).toBe('points10');
      expect(ratingScaleOf({ max: 100, step: 1 })).toBe('points100');
      expect(ratingScaleOf({ max: 10, step: 0.25 })).toBe('custom');
      expect(ratingScaleOf({ max: 7, step: 1 })).toBe('custom');
    });

    it('reads and writes the two stored fields of brews and of beans', () => {
      const settings = plain({
        brew_rating: 10,
        brew_rating_steps: 1,
        bean_rating: 5,
        bean_rating_steps: 0.5,
      });
      expect(ratingBounds(settings, 'brew')).toEqual({ max: 10, step: 1 });
      expect(ratingBounds(settings, 'bean')).toEqual({ max: 5, step: 0.5 });
      expect(ratingPatch('brew', RATING_SCALES.points100)).toEqual({
        brew_rating: 100,
        brew_rating_steps: 1,
      });
      expect(ratingPatch('bean', RATING_SCALES.stars5Half)).toEqual({
        bean_rating: 5,
        bean_rating_steps: 0.5,
      });
    });

    it('takes the scale back from what it stored', () => {
      for (const scale of Object.values(RATING_SCALES)) {
        const stored = withPatch(plain(), ratingPatch('brew', scale));
        expect(ratingScaleOf(ratingBounds(stored, 'brew'))).not.toBe('custom');
      }
    });

    it('counts the stored entries rated above a maximum', () => {
      const stored = [
        { rating: 4 },
        { rating: 8 },
        { rating: 10 },
        {},
        null,
        { rating: 'x' },
      ];
      expect(ratingsAbove(stored, 5)).toBe(2);
      expect(ratingsAbove(stored, 10)).toBe(0);
    });

    it('shows 5 whole or half stars as stars, every other scale as points', () => {
      expect(ratingAsStars(5, 1)).toBeTrue();
      expect(ratingAsStars(5, 0.5)).toBeTrue();
      expect(ratingAsStars(5, 0.25)).toBeFalse();
      expect(ratingAsStars(10, 1)).toBeFalse();
      expect(ratingAsStars(100, 0.5)).toBeFalse();
      expect(ratingDisplay(3.25, 5, 0.25, 'en').text).toBe('3.25/5');
      expect(ratingDisplay(3.25, 5, 0.25, 'en').stars).toBeFalse();
    });

    it('shows a scale below 5 as points, as the lists do', () => {
      expect(ratingAsStars(3, 1)).toBeFalse();
      expect(ratingDisplay(2, 3, 1, 'en')).toEqual({
        text: '2/3',
        number: '2',
        stars: false,
        over: false,
        empty: false,
      });
    });

    it('shows a scale of 5 stars as stars with the number, above as points', () => {
      expect(ratingDisplay(4.5, 5, 0.5, 'de')).toEqual({
        text: '4,5',
        number: '4,5',
        stars: true,
        over: false,
        empty: false,
      });
      expect(ratingDisplay(8, 10, 1, 'en').text).toBe('8/10');
      expect(ratingDisplay(82, 100, 1, 'en').text).toBe('82/100');
    });

    it('shows no rating as a dash and a rating above the scale as such', () => {
      expect(ratingDisplay(0, 5, 1, 'en')).toEqual({
        text: '–',
        number: '',
        stars: false,
        over: false,
        empty: true,
      });
      expect(ratingDisplay(Number.NaN, 5, 1, 'en').empty).toBeTrue();
      expect(ratingDisplay(8, 5, 1, 'en')).toEqual({
        text: '8',
        number: '8',
        stars: true,
        over: true,
        empty: false,
      });
    });

    it('shows the stored rating with at most two decimals, also off the steps', () => {
      expect(ratingDisplay(4.25, 5, 0.5, 'de').text).toBe('4,25');
      expect(ratingDisplay(4.5, 5, 1, 'de').text).toBe('4,5');
      expect(ratingDisplay(7.125, 10, 1, 'en')).toEqual({
        text: '7.13/10',
        number: '7.13',
        stars: false,
        over: false,
        empty: false,
      });
    });

    it('takes the digits of the milliseconds from the settings', () => {
      const ms = (on: boolean, digits: number) =>
        msDigitsOf({
          brew_milliseconds: on,
          brew_milliseconds_leading_digits: digits,
        });
      expect(ms(false, 3)).toBe(0);
      expect(ms(true, 2)).toBe(2);
      expect(ms(true, 3)).toBe(3);
      expect(ms(true, 0)).toBe(1);
    });

    it('formats with a plain number when the language is unknown', () => {
      expect(ratingDisplay(4.5, 5, 0.5, '??').text).toBe('4.5');
    });

    it('gives a sample rating on the step of each scale', () => {
      expect(ratingSample(RATING_SCALES.stars5)).toBe(4);
      expect(ratingSample(RATING_SCALES.stars5Half)).toBe(4.5);
      expect(ratingSample(RATING_SCALES.points10)).toBe(9);
      expect(ratingSample(RATING_SCALES.points100)).toBe(90);
    });
  });

  describe('switch with its value', () => {
    it('shows the stored value, off while the switch is off', () => {
      const settings = plain({
        brew_timer_start_delay_active: false,
        brew_timer_start_delay_time: 4,
      });
      expect(offStepperState(settings, 'startDelay')).toEqual({
        value: 4,
        off: true,
      });
      expect(
        offStepperState(
          withPatch(settings, { brew_timer_start_delay_active: true }),
          'startDelay',
        ),
      ).toEqual({ value: 4, off: false });
    });

    it('switches off without touching the value, and on with the value', () => {
      expect(offStepperPatch('pressureStop', null)).toEqual({
        pressure_threshold_stop_shot_active: false,
      });
      expect(offStepperPatch('scaleStartAtWeight', 0.5)).toEqual({
        bluetooth_scale_listening_threshold_active: true,
        bluetooth_scale_listening_threshold_start: 0.5,
      });
    });

    it('gives the state of every switch with its value at once', () => {
      const states = offStepperStates(
        plain({ temperature_threshold_active: true }),
      );
      expect(Object.keys(states)).toEqual(Object.keys(OFF_STEPPERS));
      expect(states.temperatureStart.off).toBeFalse();
      expect(states.pressureStart.off).toBeTrue();
    });

    it('pairs each switch with a number of the default settings', () => {
      const defaults = plain();
      for (const [active, value] of Object.values(OFF_STEPPERS)) {
        expect(typeof defaults[active])
          .withContext(active)
          .toBe('boolean');
        expect(typeof defaults[value])
          .withContext(value)
          .toBe('number');
      }
    });
  });

  describe('time display', () => {
    it('reads whole seconds while milliseconds are off', () => {
      expect(
        timeDecimalsOf(
          plain({
            brew_milliseconds: false,
            brew_milliseconds_leading_digits: 2,
          }),
        ),
      ).toBe(0);
      expect(
        timeDecimalsOf(
          plain({
            brew_milliseconds: true,
            brew_milliseconds_leading_digits: 2,
          }),
        ),
      ).toBe(2);
      expect(
        timeDecimalsOf(
          plain({
            brew_milliseconds: true,
            brew_milliseconds_leading_digits: 7,
          }),
        ),
      ).toBe(3);
    });

    it('keeps the decimals for later when whole seconds are chosen', () => {
      expect(timeDecimalsPatch(0)).toEqual({ brew_milliseconds: false });
      expect(timeDecimalsPatch(1)).toEqual({
        brew_milliseconds: true,
        brew_milliseconds_leading_digits: 1,
      });
    });
  });

  describe('scale timer on opening the form', () => {
    it('is on or off when both agree, and mixed otherwise', () => {
      const both = (stop: boolean, reset: boolean) =>
        scaleTimerOnOpen(
          plain({
            bluetooth_scale_stop_timer_on_brew: stop,
            bluetooth_scale_reset_timer_on_brew: reset,
          }),
        );
      expect(both(true, true)).toBe('on');
      expect(both(false, false)).toBe('off');
      expect(both(true, false)).toBe('mixed');
      expect(scaleTimerOnOpenPatch(false)).toEqual({
        bluetooth_scale_stop_timer_on_brew: false,
        bluetooth_scale_reset_timer_on_brew: false,
      });
    });
  });

  describe('start axes of the live graph', () => {
    it('takes the weight from the second largest of the last five brews plus 10 %', () => {
      const brews = [
        brew(1, { brew_quantity: 900, brew_time: 2000 }),
        brew(2, { brew_quantity: 250, brew_time: 180 }),
        brew(3, { brew_quantity: 300, brew_time: 200 }),
        brew(4, { brew_quantity: 320, brew_time: 1200 }),
        brew(5, { brew_quantity: 280, brew_time: 190 }),
        brew(6, { brew_quantity: 260, brew_time: 170 }),
      ];
      // The oldest brew (900 g) is not among the last five; the forgotten
      // timer (1200 s) is the largest and is left out.
      // The time axis always starts with the graph time setting.
      expect(startAxes(brews, false)).toEqual({ weight: 330 });
    });

    it('reads the beverage of an espresso as its weight', () => {
      const brews = [
        brew(1, { brew_beverage_quantity: 36, brew_quantity: 0 }),
        brew(2, { brew_beverage_quantity: 40 }),
        brew(3, { brew_beverage_quantity: 38 }),
      ];
      expect(startAxes(brews, true).weight).toBe(42);
    });

    it('has a whole number in its middle, which the live view shows too, wherever it begins', () => {
      const weightAxis = (grams: number, lower = 0) => {
        const settings = plain({
          graph_weight: {
            FILTER: { lower, upper: 300 },
            ESPRESSO: { lower: 0, upper: 50 },
          },
        });
        const brews = [1, 2, 3].map((at) => brew(at, { brew_quantity: grams }));
        const { upper } = withStartAxes(
          settings,
          false,
          startAxes(brews, false),
        ).graph_weight.FILTER;
        return [(lower + upper) / 2, upper];
      };
      // 275 and 13.2 with the 10 %; 40 × 1.1 is even already.
      expect(weightAxis(250)).toEqual([138, 276]);
      expect(weightAxis(12)).toEqual([7, 14]);
      expect(weightAxis(40)).toEqual([22, 44]);
      expect(weightAxis(250, 25)).toEqual([150, 275]);
      expect(weightAxis(250, 30)).toEqual([153, 276]);
    });

    it('leaves an axis to the setting with fewer than three values', () => {
      const brews = [
        brew(1, { brew_quantity: 250, brew_time: 0 }),
        brew(2, { brew_quantity: 260 }),
        brew(3, { brew_quantity: 270, brew_time: 180 }),
        null,
      ];
      expect(startAxes(brews, false)).toEqual({ weight: 286 });
      expect(startAxes([], false)).toEqual({});
    });

    it('puts the start weight in place of the stored one and keeps the graph time', () => {
      const settings = plain();
      const axes = withStartAxes(settings, true, { weight: 44 });
      expect(axes.graph_weight.ESPRESSO).toEqual({
        lower: settings.graph_weight.ESPRESSO.lower,
        upper: 44,
      });
      expect(axes.graph_weight.FILTER).toEqual(settings.graph_weight.FILTER);
      expect(axes.graph_time).toEqual(settings.graph_time);
      expect(axes.graph_flow).toEqual(settings.graph_flow);
      expect(axes.graph_pressure).toEqual(settings.graph_pressure);
    });

    it('keeps the stored axes without start axes or below the lower end', () => {
      const settings = plain({
        graph_weight: {
          FILTER: { lower: 50, upper: 300 },
          ESPRESSO: { lower: 0, upper: 50 },
        },
      });
      const axes = withStartAxes(settings, false, { weight: 40 });
      expect(axes.graph_weight).toEqual(settings.graph_weight);
      expect(axes.graph_time).toEqual(settings.graph_time);
    });
  });
});
