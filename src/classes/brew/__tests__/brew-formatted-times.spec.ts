import { Brew } from 'src/classes/brew/brew';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import { Settings } from '../../settings/settings';
import BaristamodeBrew from '../baristamodeBrew';

/**
 * The times a brew shows in the list, on its card and on the share image:
 * minutes and seconds below an hour, with hours from one hour on, and the
 * milliseconds as many digits as set.
 */
describe('Brew times as shown', () => {
  let settings: Settings;

  beforeEach(() => {
    settings = new Settings();
    spyOn(UISettingsStorage, 'getInstance').and.returnValue({
      getSettings: () => settings,
    } as UISettingsStorage);
  });

  function showMilliseconds(digits: number): void {
    settings.brew_milliseconds = true;
    settings.brew_milliseconds_leading_digits = digits;
  }

  describe('brew time', () => {
    function shown(seconds: number, milliseconds = 0): string {
      return Object.assign(new Brew(), {
        brew_time: seconds,
        brew_time_milliseconds: milliseconds,
      }).getFormattedTotalCoffeeBrewTime();
    }

    it('shows minutes and seconds below an hour', () => {
      expect(shown(0)).toBe('00:00');
      expect(shown(65)).toBe('01:05');
      expect(shown(3599)).toBe('59:59');
    });

    it('shows the hours from one hour on', () => {
      expect(shown(3600)).toBe('01:00:00');
      expect(shown(3725)).toBe('01:02:05');
      expect(shown(18 * 3600 + 30)).toBe('18:00:30');
    });

    it('leaves the milliseconds out unless they are turned on', () => {
      expect(shown(65, 450)).toBe('01:05');
    });

    it('shows the milliseconds with the digits set', () => {
      showMilliseconds(3);
      expect(shown(65, 450)).toBe('01:05.450');

      showMilliseconds(2);
      expect(shown(65, 450)).toBe('01:05.45');

      showMilliseconds(1);
      expect(shown(65, 450)).toBe('01:05.4');
    });

    it('shows the milliseconds also with hours', () => {
      showMilliseconds(1);

      expect(shown(3725, 120)).toBe('01:02:05.1');
    });

    itKnownWrong(
      'counts the hours on beyond a day, as a cold brew takes',
      'starts again at 00 after 24 hours',
      () => {
        expect(shown(24 * 3600 + 5 * 60)).toBe('24:05:00');
        expect(shown(26 * 3600)).toBe('26:00:00');
      },
    );
  });

  describe('the other times of a brew', () => {
    const fields: {
      name: string;
      seconds: keyof Brew;
      milliseconds: keyof Brew;
      shown: (brew: Brew) => string;
    }[] = [
      {
        name: 'grind time',
        seconds: 'mill_timer',
        milliseconds: 'mill_timer_milliseconds',
        shown: (brew) => brew.getFormattedTotalMillTimerTime(),
      },
      {
        name: 'temperature time',
        seconds: 'brew_temperature_time',
        milliseconds: 'brew_temperature_time_milliseconds',
        shown: (brew) => brew.getFormattedTotalCoffeeTemperatureTime(),
      },
      {
        name: 'blooming time',
        seconds: 'coffee_blooming_time',
        milliseconds: 'coffee_blooming_time_milliseconds',
        shown: (brew) => brew.getFormattedTotalCoffeeBloomingTime(),
      },
      {
        name: 'first drip time',
        seconds: 'coffee_first_drip_time',
        milliseconds: 'coffee_first_drip_time_milliseconds',
        shown: (brew) => brew.getFormattedTotalCoffeeFirstDripTime(),
      },
    ];

    for (const field of fields) {
      it(`shows the ${field.name} like the brew time`, () => {
        const brew = (seconds: number, milliseconds: number) =>
          field.shown(
            Object.assign(new Brew(), {
              [field.seconds]: seconds,
              [field.milliseconds]: milliseconds,
            }),
          );

        expect(brew(65, 450)).toBe('01:05');
        expect(brew(3725, 0)).toBe('01:02:05');

        showMilliseconds(2);
        expect(brew(65, 450)).toBe('01:05.45');
        expect(brew(3725, 450)).toBe('01:02:05.45');
      });
    }
  });

  describe('of a barista mode brew', () => {
    function baristaBrew(values: Partial<BaristamodeBrew>): BaristamodeBrew {
      return Object.assign(new BaristamodeBrew(), values);
    }

    it('shows the brew time like a brew does', () => {
      expect(
        baristaBrew({ brew_time: 28 }).getFormattedTotalCoffeeBrewTime(),
      ).toBe('00:28');
      expect(
        baristaBrew({ brew_time: 3725 }).getFormattedTotalCoffeeBrewTime(),
      ).toBe('01:02:05');

      showMilliseconds(3);
      expect(
        baristaBrew({
          brew_time: 28,
          brew_time_milliseconds: 305,
        }).getFormattedTotalCoffeeBrewTime(),
      ).toBe('00:28.305');
    });

    it('shows the blooming and first drip time like a brew does', () => {
      showMilliseconds(1);
      const shown = baristaBrew({
        coffee_blooming_time: 5,
        coffee_blooming_time_milliseconds: 500,
        coffee_first_drip_time: 3725,
        coffee_first_drip_time_milliseconds: 200,
      });

      expect(shown.getFormattedTotalCoffeeBloomingTime()).toBe('00:05.5');
      expect(shown.getFormattedTotalCoffeeFirstDripTime()).toBe('01:02:05.2');
    });
  });

  describe('coffee brew time after the first drip', () => {
    it('subtracts the first drip with milliseconds', () => {
      showMilliseconds(1);

      expect(
        Object.assign(new Brew(), {
          brew_time: 30,
          brew_time_milliseconds: 500,
          coffee_first_drip_time: 8,
          coffee_first_drip_time_milliseconds: 200,
        }).getFormattedCoffeeBrewTime(),
      ).toBe('00:00:22.3');
    });

    it('takes a first drip of only milliseconds into account', () => {
      showMilliseconds(3);

      expect(
        Object.assign(new Brew(), {
          brew_time: 30,
          brew_time_milliseconds: 0,
          coffee_first_drip_time: 0,
          coffee_first_drip_time_milliseconds: 400,
        }).getFormattedCoffeeBrewTime(),
      ).toBe('00:00:29.600');
    });

    it('shows a minus when the first drip came after the end of the brew time', () => {
      expect(
        Object.assign(new Brew(), {
          brew_time: 30,
          coffee_first_drip_time: 40,
        }).getFormattedCoffeeBrewTime(),
      ).toBe(' - 00:00:10');
    });
  });
});
