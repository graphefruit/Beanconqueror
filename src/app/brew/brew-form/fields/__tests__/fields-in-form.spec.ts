import type { Type, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { OpenedForm } from '../../__tests__/opened-form';
import type { ClockPace } from '../../../../../brew-session/session-clock';
import { typeKeys } from '../../../../../components/ui/select-on-focus/__tests__/tap-field';
import type { IBrew } from '../../../../../interfaces/brew/iBrew';
import {
  brewAt,
  kitchen,
} from '../../../../../stores/brews/__tests__/kitchen-to-brew-in';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../../test-utils/fake-clock';
import { runFramesAtOnce } from '../../../../../test-utils/frames-at-once';
import { NewBrewFields } from '../../../../../test-utils/new-brew-fields';
import { tap } from '../../../../../test-utils/tap';
import { BrewFormSources } from '../../brew-form-sources';
import { BrewNewPage } from '../../brew-new.page';
import { BrewStoredPage } from '../../brew-stored.page';

/** The times that have a clock of their own, by their names. */
const CLOCKS = [
  ['Grind Time', 'mill_timer'],
  ['Temperature Time', 'brew_temperature_time'],
] as const;

const STORED = {
  ...brewAt(50, {
    bean: 'kenya',
    method_of_preparation: 'v60',
    mill: 'comandante',
    grind_weight: 15,
    brew_time: 165,
    mill_timer: 20,
    brew_temperature_time: 20,
  }),
  attachments: [],
} as unknown as IBrew;

describe('the fields in the form of a brew', () => {
  let form: OpenedForm<BrewNewPage | BrewStoredPage>;
  let fields: NewBrewFields;

  beforeEach(() => runFramesAtOnce());

  afterEach(() => {
    form.close();
    discardPendingTimers();
    uninstallFakeClock();
  });

  async function open(
    page: Type<BrewNewPage | BrewStoredPage>,
    milliseconds = false,
  ): Promise<void> {
    const isStored = page === BrewStoredPage;
    form = new OpenedForm(
      page,
      isStored ? { brew: STORED } : {},
      kitchen(isStored ? { brews: [{ ...STORED }] } : {}),
    );
    if (milliseconds) {
      const { pace } = TestBed.inject(BrewFormSources);
      (pace as WritableSignal<ClockPace>).set({
        tickMs: 10,
        withMilliseconds: true,
      });
    }
    await form.filled();
    installFakeClock();
    fields = new NewBrewFields({
      form: () => form.element,
      chosen: () => undefined,
    });
  }

  const press = async (key: string) => {
    tap(form.element, key);
    await advance();
  };

  it('are a dash as long as nothing is known of them', async () => {
    await open(BrewNewPage);

    for (const name of [
      'Bean weight (g)',
      'Grind Speed (rpm)',
      'Grind Time',
      'Beverage quantity',
      'Brew time',
      'Bloom Time / Pre-infusion',
      'Total dissolved solids %',
      'Temperature Time',
    ]) {
      expect(await fields.shown(name))
        .withContext(name)
        .toBe('–');
    }
  });

  for (const [name, key] of CLOCKS) {
    for (const [milliseconds, counted] of [
      [false, 0],
      [true, 300],
    ] as const) {
      const how = `${milliseconds ? 'with' : 'without'} milliseconds: ${name}`;

      it(`count in a brew that is saved or put aside while their clock runs, ${how}`, async () => {
        await open(BrewNewPage, milliseconds);
        expect(form.brew.isBegun()).toBeFalse();

        await press(`Start timer: ${name}`);
        await advance(4300);

        const saved = form.brew.asBrew();
        const { values } = form.brew.kept(Date.now()).entry.draft;
        for (const brew of [saved, values]) {
          expect([brew[key], brew[`${key}_milliseconds`]]).toEqual([
            4,
            counted,
          ]);
        }
        // So it is asked about before it closes.
        expect(form.brew.isBegun()).toBeTrue();
      });

      it(`count on in a stored brew that is saved while their clock runs, ${how}`, async () => {
        await open(BrewStoredPage, milliseconds);
        expect(form.brew.isBegun()).toBeFalse();

        await press(`Start timer: ${name}`);
        await advance(4300);

        const brew = form.brew.asBrew();
        expect([brew[key], brew[`${key}_milliseconds`]]).toEqual([24, counted]);
        expect(form.brew.isBegun()).toBeTrue();
      });
    }
  }

  it('are only to read while their clock runs, and typed again once it stands', async () => {
    await open(BrewNewPage);
    await press('Start timer: Grind Time');
    await advance(3000);
    expect(await fields.locked('Grind Time')).toBeTrue();
    expect(await fields.shown('Grind Time')).toBe('0:03,0');

    await press('Pause timer: Grind Time');
    await advance(5000);

    expect(await fields.shown('Grind Time')).toBe('0:03,0');
    await fields.setTime('Grind Time', '1:10');
    await press('Resume timer: Grind Time');
    await advance(2000);
    expect(form.brew.asBrew().mill_timer).toBe(72);
  });

  it('lose nothing of a time that is taken in several stretches', async () => {
    await open(BrewNewPage);

    for (const key of ['Start', 'Resume', 'Resume', 'Resume', 'Resume']) {
      await press(`${key} timer: Grind Time`);
      await advance(1900);
      await press('Pause timer: Grind Time');
      await advance(1000);
    }

    expect(form.brew.asBrew().mill_timer).toBe(9);
  });

  it('stay where they are until nobody types any more, also where there is more to work out by then', async () => {
    await open(BrewNewPage);
    const before = await fields.names();
    const type = (name: string, text: string) => {
      form
        .all<HTMLLabelElement>('label')
        .find(({ textContent }) => textContent.trim() === name)
        .control.focus();
      typeKeys(text);
    };

    type('Total dissolved solids (TDS)', '1,3');
    type('Beverage quantity', '240');
    // With that both are there which the yield is worked out of.
    type('Notes', 'sweet');
    await advance();
    expect(form.brew.asBrew().brew_beverage_quantity).toBe(240);
    expect(await fields.names()).toEqual(before);

    (document.activeElement as HTMLElement).blur();
    await advance();

    expect(await fields.shown('Extraction Yield %')).toBe('19,5');
    expect((await fields.names()).length).toBe(before.length + 1);
  });

  it('give the time of the brew to its clock, which goes on from there', async () => {
    await open(BrewNewPage);

    await fields.setTime('Brew time', '0:12');

    expect(form.session.clock.now()).toEqual({ seconds: 12, milliseconds: 0 });
    expect(form.brew.asBrew().brew_time).toBe(12);
    expect(await fields.shown('Brew time')).toBe('0:12,0');
  });
});
