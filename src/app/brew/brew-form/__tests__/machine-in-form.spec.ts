import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { chosenMachine } from '../../../../brew-session/rules/machine-capabilities';
import { shotStart } from '../../../../brew-session/rules/start-rules';
import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import {
  BREWS,
  espresso,
  kitchen,
  settings,
  v60,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { sourcesWith } from '../../../../test-utils/sources-with';
import { StandInMachine } from '../../../../test-utils/stand-in-machine';
import { BrewNewPage } from '../brew-new.page';
import { BrewStoredPage } from '../brew-stored.page';
import { brewSuggestions } from '../brew-suggestions';
import { MACHINE_OF_BREW } from '../form-machine';
import { shownMachine } from '../shown-machine';
import { OpenedForm } from './opened-form';

const { METICULOUS, SANREMO_YOU, XENIA } = PreparationDeviceType;
/** A brew at a Sanremo YOU that has chosen nothing. */
const RECORDED = 'Sanremo YOU, Record only, Start and stop at the machine';

/** What the form shows of a machine while that is looked for, there, off or away. */
describe('the row of the machine in the form of a brew', () => {
  let form: OpenedForm<BrewNewPage>;
  let machine: StandInMachine;

  beforeEach(() => {
    runFramesAtOnce();
    machine = new StandInMachine();
    TestBed.overrideProvider(MACHINE_OF_BREW, { useValue: machine });
  });
  afterEach(() => form.close());

  /** A new espresso where the last one was made with `params` at such a machine. */
  async function brewAt(
    type: PreparationDeviceType,
    params: object = {},
  ): Promise<void> {
    const { manage_parameters } = settings(true);
    const connected = { connectedPreparationDevice: { type } };
    machine.searches(type);
    form = new OpenedForm(
      BrewNewPage,
      { loadSpecificLastPreparation: { config: { uuid: 'espresso' } } },
      kitchen({
        // The card has no other field that keeps it there.
        settings: settings(true, {
          manage_parameters: { ...manage_parameters, pressure_profile: false },
        }),
        methods: [espresso(connected as object), v60()],
        brews: [{ ...BREWS[2], preparationDeviceBrew: { type, params } }],
      }),
    );
    await form.filled();
  }
  const row = () => {
    const [button] = form.all('app-brewing-card button');
    return button?.ariaLabel;
  };

  it('says how it stands: looked for, on, in standby, away', async () => {
    await brewAt(SANREMO_YOU);
    expect(row()).toContain('searching …');

    machine.answers(SANREMO_YOU);
    await form.drawn();
    expect(row()).toBe(`${RECORDED}, on`);

    machine.isOff.set(true);
    await form.drawn();
    expect(row()).toBe(`${RECORDED}, standby`);

    machine.goesOutOfReach();
    await form.drawn();
    expect(row()).toBe('Sanremo YOU, Start and stop by hand, unreachable');
  });

  it('says that it is looked for once more, and in vain again', async () => {
    await brewAt(SANREMO_YOU);
    machine.goesOutOfReach();
    machine.isLookedFor.set(true);
    await form.drawn();
    expect(row()).toContain('searching …');

    machine.isLookedFor.set(false);
    await form.drawn();
    expect(row()).toContain('unreachable');
  });

  it('says that it is away also where only its silence tells that', async () => {
    await brewAt(METICULOUS);
    machine.answers(METICULOUS);
    const away = { machine: METICULOUS, machineAway: true };
    form.session.sources.set(sourcesWith(away));
    await form.drawn();
    expect(row()).toContain('unreachable');
  });

  it('says "connected" of one that does not tell whether it is switched on', async () => {
    await brewAt(METICULOUS);
    machine.answers(METICULOUS);
    await form.drawn();

    expect(row()).toBe('Meticulous, connected');
  });

  it('is there also for a machine that nothing is known of before it has answered', async () => {
    await brewAt(XENIA, { scriptStartId: 3 });
    expect(form.brew.entry().machine).toBeUndefined();
    expect(row()).toBe('Xenia, searching …');

    machine.goesOutOfReach();
    await form.drawn();
    expect(row()).toBe('Xenia, Start and stop by hand, unreachable');
  });

  it('says nothing of how another machine stands, as that of the method before for a moment', async () => {
    await brewAt(SANREMO_YOU);
    machine.answers(METICULOUS);
    await form.drawn();

    expect(row()).toBe(RECORDED);
  });

  it('goes with its machine, and the card with it', async () => {
    await brewAt(SANREMO_YOU);
    expect(form.all('app-brewing-card').length).toBe(1);

    machine.connection.set(undefined);
    form.brew.change((held) => ({
      held: { ...held, entry: { ...held.entry, machine: undefined } },
    }));
    form.brew.change((held) => ({
      held: {
        ...held,
        entry: {
          ...held.entry,
          draft: {
            ...held.entry.draft,
            values: {
              ...held.entry.draft.values,
              method_of_preparation: 'v60',
            },
          },
        },
      },
    }));
    await form.drawn();
    expect(form.all('app-brewing-card').length).toBe(0);
  });

  it('waits for the machine where that has lost the profile of the last brew', async () => {
    await brewAt(METICULOUS, { chosenProfileId: 'deleted' });
    const startsBy = () =>
      shotStart(
        chosenMachine(
          { ...machine.connection(), driver: {} as never },
          form.brew.plan().choice,
        ),
      );
    expect(startsBy()).toBe('app');

    machine.answers(METICULOUS, new Map([['classic', 'Classic']]));

    // In the very turn in which it answers, so before a start is offered.
    expect(startsBy()).toBe('machine');
    form.session.offers.set(new Set(['waitForMachine']));
    await form.drawn();
    expect(form.find('app-brew-bar').textContent).toContain(
      'Wait for the machine',
    );
  });
});

describe('the machine of a stored brew', () => {
  let form: OpenedForm<BrewStoredPage>;
  let machine: StandInMachine;

  beforeEach(() => {
    runFramesAtOnce();
    machine = new StandInMachine();
    TestBed.overrideProvider(MACHINE_OF_BREW, { useValue: machine });
  });
  afterEach(() => form.close());

  /** Made from place 3 of a Sanremo YOU, with a method that has such a machine by now. */
  async function madeAtSanremo(now: PreparationDeviceType): Promise<void> {
    const params = {
      selectedMode: SanremoYOUMode.SLOT_CONTROLLING,
      slot: 3,
      stopAtWeight: 36,
    };
    const brew = {
      ...BREWS[2],
      preparationDeviceBrew: { type: SANREMO_YOU, params },
    };
    const connected = { connectedPreparationDevice: { type: now } };
    form = new OpenedForm(
      BrewStoredPage,
      { brew },
      kitchen({
        methods: [espresso(connected as object), v60()],
        brews: [brew],
      }),
    );
    await form.filled();
    machine.answers(now, new Map([[3, 'Bloom']]));
    await form.drawn();
  }
  const shown = () =>
    runInInjectionContext(form.get(Injector as never), shownMachine)();

  it('goes by what that tells of itself', async () => {
    await madeAtSanremo(SANREMO_YOU);

    expect(shown().facts.names?.get(3)).toBe('Bloom');
    expect(shown().facts.connected).toBeTrue();
    expect(shown().stands).toBeDefined();
  });

  it('goes by nothing that another one tells, which its method has by now', async () => {
    await madeAtSanremo(XENIA);

    expect(shown().name).toBe('Sanremo YOU');
    expect(shown().facts.names).toBeUndefined();
    expect(shown().facts.connected).toBeUndefined();
    expect(shown().stands).toBeUndefined();
  });
});

describe('the profile of a brew in its form', () => {
  let form: OpenedForm<BrewNewPage>;

  beforeEach(() => runFramesAtOnce());
  afterEach(() => form.close());

  it('has a card of its own, and suggests those of earlier brews, the newest first', async () => {
    form = new OpenedForm(
      BrewNewPage,
      {},
      kitchen({
        brews: BREWS.map((brew, at) => ({
          ...brew,
          pressure_profile: ['Lever', 'Turbo', 'Lever', 'Slayer'][at],
        })),
      }),
    );
    await form.filled();
    const { pressure_profile: suggest } = runInInjectionContext(
      form.get(Injector as never),
      brewSuggestions,
    );

    expect(form.all('app-brewing-card app-profile-field').length).toBe(1);
    expect(suggest('', 8).own.map(({ text }) => text)).toEqual([
      'Slayer',
      'Lever',
      'Turbo',
    ]);
  });
});
