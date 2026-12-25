import { Brew } from '../../../classes/brew/brew';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { kitchen, withBrew } from '../../../test-utils/brew-form-data';
import { BrewFormFields } from '../../../test-utils/brew-form-fields';
import {
  BrewFormHarness,
  StoredForBrewing,
} from '../../../test-utils/brew-form-harness';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import { STORED_BREW } from '../../../test-utils/stored-entries';

/** The times of an espresso, which has them all, and what the brew has of them. */
const TIMES = {
  'Grind Time': 'mill_timer',
  'Temperature Time': 'brew_temperature_time',
  'Brew time': 'brew_time',
  'Bloom Time / Pre-infusion': 'coffee_blooming_time',
  'First drip time': 'coffee_first_drip_time',
} as const satisfies Record<string, keyof IBrew>;

/** What is entered, how it is shown, and the seconds the brew has. */
const ENTERED = [
  ['45', '0:45', 45],
  ['59:59', '59:59', 3599],
  ['1:00:00', '1:00:00', 3600],
  ['12:00:00', '12:00:00', 43_200],
  ['23:59:59', '23:59:59', 86_399],
] as const;

/** 0:28.350 and 0:06.020. */
const SHOT: Partial<Brew> = {
  method_of_preparation: 'Lever',
  mill: 'Conical grinder',
  brew_time: 28,
  brew_time_milliseconds: 350,
  coffee_first_drip_time: 6,
  coffee_first_drip_time_milliseconds: 20,
};

/** The times of a brew as a person sets them, and when it was made. */
describe('The times of a brew', () => {
  let form: BrewFormHarness;
  let stored: StoredForBrewing;

  beforeEach(() => {
    form = new BrewFormHarness();
    stored = kitchen();
  });

  afterEach(() => form.close());

  async function openNew(): Promise<BrewFormFields> {
    await form.store(stored);
    await form.open({ preparation: 'Lever' });
    return form.fields;
  }

  async function edit(brew: Partial<Brew>): Promise<BrewFormFields> {
    await form.store(withBrew(stored, brew));
    await form.open({ edit: STORED_BREW });
    return form.fields;
  }

  for (const [field, key] of Object.entries(TIMES)) {
    it(`can last for hours: ${field}`, async () => {
      const fields = await openNew();

      await fields.setTime(field, '1:02:03');

      expect(await fields.shown(field)).toBe('1:02:03');
      expect((await form.save())[key]).toBe(3723);
    });
  }

  for (const [time, shown, seconds] of ENTERED) {
    it(`are shown and stored as they are entered: ${time}`, async () => {
      const fields = await openNew();

      await fields.setTime('Brew time', time);

      expect(await fields.shown('Brew time')).toBe(shown);
      expect((await form.save()).brew_time).toBe(seconds);
    });
  }

  it('stay as they were when another one is given up', async () => {
    const fields = await edit(SHOT);

    await fields.giveUpTime('Brew time', '0:45');

    expect(await fields.shown('Brew time')).toBe('0:28');
    expect((await form.save()).brew_time).toBe(28);
  });

  // The time of the brew and the others each have a timer of their own kind.
  for (const field of ['Brew time', 'Grind Time']) {
    it(`open one dialog when a tap comes twice: ${field}`, async () => {
      const fields = await openNew();

      await fields.tapTimeTwice(field);

      const dialogs = form.opened.filter((id) => id === 'datetime-popover');
      expect(dialogs.length).toBe(1);
    });
  }

  it('are gone with their milliseconds once they are deleted', async () => {
    stored.settings.brew_milliseconds = true;
    const fields = await edit(SHOT);
    expect(await fields.shown('Brew time')).toBe('0:28.350');

    await fields.deleteTime('Brew time');

    expect(await fields.empty('Brew time')).toBeTrue();
    const brew = await form.save();
    expect([brew.brew_time, brew.brew_time_milliseconds]).toEqual([0, 0]);
  });

  itKnownWrong(
    'have their milliseconds beside the seconds once they are entered',
    'they are a fraction of the seconds, and the milliseconds are 0',
    async () => {
      stored.settings.brew_milliseconds = true;
      const fields = await openNew();

      await fields.setTime('Brew time', '1:15.250');

      const brew = await form.save();
      expect([brew.brew_time, brew.brew_time_milliseconds]).toEqual([75, 250]);
    },
  );

  itKnownWrong(
    'keep the milliseconds nobody sees when they are taken as they are',
    'the seconds get them as a fraction besides, so they count twice',
    async () => {
      const fields = await edit(SHOT);

      await fields.confirmTime('Brew time');

      const brew = await form.save();
      expect([brew.brew_time, brew.brew_time_milliseconds]).toEqual([28, 350]);
    },
  );

  itKnownWrong(
    'are what is entered where milliseconds are not shown',
    'those of the time before are added to it',
    async () => {
      const fields = await edit(SHOT);

      await fields.setTime('First drip time', '0:09');

      const brew = await form.save();
      expect([
        brew.coffee_first_drip_time,
        brew.coffee_first_drip_time_milliseconds,
      ]).toEqual([9, 0]);
    },
  );

  for (const field of ['Grind Time', 'Temperature Time'] as const) {
    it(`can be taken with a clock of their own, over a pause: ${field}`, async () => {
      const fields = await openNew();

      await form.tap(`Start timer: ${field}`);
      await form.wait(4600);
      await form.tap(`Pause timer: ${field}`);
      await form.wait(5000);
      expect(await fields.shown(field)).toBe('0:04');
      await form.tap(`Resume timer: ${field}`);
      await form.wait(3700);
      await form.tap(`Pause timer: ${field}`);

      // It goes on with the part of a second that nobody sees.
      expect(await fields.shown(field)).toBe('0:08');
      expect((await form.save())[TIMES[field]]).toBe(8);
    });

    it(`are taken with their milliseconds where those are shown: ${field}`, async () => {
      stored.settings.brew_milliseconds = true;
      const fields = await openNew();

      await form.tap(`Start timer: ${field}`);
      await form.wait(4300);
      await form.tap(`Pause timer: ${field}`);
      expect(await fields.shown(field)).toBe('0:04.300');
      await form.wait(5000);
      await form.tap(`Resume timer: ${field}`);
      await form.wait(3450);
      await form.tap(`Pause timer: ${field}`);

      expect(await fields.shown(field)).toBe('0:07.750');
      const brew = await form.save();
      const key = TIMES[field];
      expect([brew[key], brew[`${key}_milliseconds`]]).toEqual([7, 750]);
    });

    for (const [milliseconds, counted] of [
      [false, 0],
      [true, 300],
    ] as const) {
      const shown = milliseconds ? 'with' : 'without';

      it(`count while their clock still runs, ${shown} milliseconds: ${field}`, async () => {
        stored.settings.brew_milliseconds = milliseconds;
        await openNew();
        await form.tap(`Start timer: ${field}`);
        await form.wait(4300);

        const brew = await form.save();

        const key = TIMES[field];
        expect(brew[key]).toBe(4);
        // The app waits a moment before it stores the brew.
        const fraction = brew[`${key}_milliseconds`];
        expect(Math.floor(fraction / 100) * 100).toBe(counted);
      });

      it(`count in a stored brew while their clock still runs, ${shown} milliseconds: ${field}`, async () => {
        stored.settings.brew_milliseconds = milliseconds;
        const key = TIMES[field];
        await edit({ ...SHOT, [key]: 20 });
        await form.tap(`Start timer: ${field}`);
        await form.wait(4300);

        const brew = await form.save();

        expect([brew[key], brew[`${key}_milliseconds`]]).toEqual([24, counted]);
      });
    }

    it(`are empty again once their clock is reset: ${field}`, async () => {
      const fields = await openNew();
      await form.tap(`Start timer: ${field}`);
      await form.wait(4000);
      await form.tap(`Pause timer: ${field}`);

      await form.tap(`Reset timer: ${field}`);

      expect(await fields.empty(field)).toBeTrue();
      expect((await form.save())[TIMES[field]]).toBe(0);
    });
  }

  describe('of the day', () => {
    const MADE_AT = new Date(2026, 0, 3, 6, 45);
    const FIELD = 'Creation Date';

    beforeEach(() => {
      stored.settings.date_format = 'YYYY/MM/DD';
    });

    it('is what somebody sets, also when the timer runs afterwards', async () => {
      const fields = await openNew();

      await fields.pickDate(FIELD, MADE_AT);
      expect(await fields.shown(FIELD)).toBe('2026/01/03 06:45');
      await form.tap('Start timer');
      await form.wait(5000);
      await form.tap('Done');

      const { config } = await form.save();
      expect(config.unix_timestamp).toBe(MADE_AT.getTime() / 1000);
    });

    it('stays that of a stored brew until somebody sets another', async () => {
      const fields = await edit(SHOT);
      const before = await fields.shown(FIELD);

      await fields.pickDate(FIELD, undefined);
      expect(await fields.shown(FIELD)).toBe(before);
      await fields.pickDate(FIELD, MADE_AT);

      const { config } = await form.save();
      expect(config.unix_timestamp).toBe(MADE_AT.getTime() / 1000);
    });
  });
});
