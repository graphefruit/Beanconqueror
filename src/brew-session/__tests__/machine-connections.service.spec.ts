import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { PreparationDeviceType } from '../../classes/preparationDevice';
import { Move2Device } from '../../classes/preparationDevice/move2/move2Device';
import {
  SanremoYOUDevice,
  SanremoYOUParams,
} from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { advance } from '../../test-utils/fake-clock';
import { BARISTA_SERIES } from '../brew-modes';
import { MachineConnections } from '../machine-connections.service';
import { MachineLink } from '../machine-link';
import { MACHINE_KINDS, RUNTIME } from './machine-kinds';
import {
  aMeticulous,
  CLOSES_SOCKET,
  OPENS_SOCKET,
  SanremoStub,
} from './machine-stubs';
import { Move2Stub } from './move2-stub';
import { ScreenWithMachine } from './screen-with-machine';
import { importedMachineStub } from './silent-machine-stubs';
import { asksBrew, notedInto } from './told-of-machine';
import { SCRIPTS, XeniaStub } from './xenia-stub';
import {
  HOLDS_NO_TARGET,
  HOLDS_TARGET,
  teaDoses,
  YoumodStub,
} from './youmod-stub';

/** Longer than each search takes, also one in vain. */
const SEARCHED_MS = 40_000;

describe('The machine of the method of a screen', () => {
  let screen: ScreenWithMachine;
  /** What drivers may have logged by the end of the test. */
  let logged: readonly string[];

  beforeEach(() => {
    screen = new ScreenWithMachine();
    logged = [];
  });

  afterEach(async () => {
    expect(await screen.close())
      .withContext('still going on')
      .toEqual([]);
    const { messages, waits, said, errors } = screen.around;
    expect([...messages, ...waits, ...said])
      .withContext('told to the user')
      .toEqual([]);
    expect(errors.length).withContext(errors.join()).toBe(logged.length);
    logged.forEach((what, i) => expect(errors[i]).toContain(what));
  });

  for (const [name, kind] of Object.entries(MACHINE_KINDS)) {
    describe(`that is a ${name}`, () => {
      const { type } = kind.there().connection;

      it('is looked for as soon as the screen is there', async () => {
        await screen.open(kind.there());
        expect(screen.stands()).toBe(`${type} looked for without driver`);
        expect(screen.sent()).toEqual([]);

        await advance(1000);
        expect(screen.sent()).toEqual(kind.finding);
        expect(screen.stands()).toBe(`${type} there with driver`);
        expect(screen.told).toEqual([
          `comes, ${type} looked for without driver`,
          `ready, ${type} there with driver`,
        ]);
      });

      it('is away once the search was in vain, and nobody has it then', async () => {
        logged = kind.logged;
        await screen.open(kind.away());
        await advance(SEARCHED_MS);

        expect(screen.sent()).toEqual(kind.inVain);
        expect(screen.stands()).toBe(`${type} away without driver`);
        expect(screen.told).toEqual([]);
      });

      it('is let go as the screen ends, after that was told', async () => {
        await screen.open(kind.there());
        await advance(1000);
        screen.sent();
        screen.told.length = 0;

        screen.end();
        expect(screen.sent()).toEqual(kind.lettingGo);
        expect(screen.told).toEqual([`goes, ${type} there with driver`]);
        expect(screen.hasEnded).toBeTrue();
      });

      it('is none any more in the turn in which another method is chosen, and let go a moment later', async () => {
        await screen.open(kind.there());
        await advance(1000);
        screen.sent();

        screen.chooseOther();
        expect(screen.stands()).toBe('none');
        expect(screen.sent()).toEqual([]);

        await advance();
        expect(screen.sent()).toEqual(kind.lettingGo);
        expect(screen.told.at(-1)).toBe('goes, none');
      });

      it('is looked for again in the turn in which its method comes back', async () => {
        await screen.open(kind.there());
        await advance(1000);
        screen.chooseOther();
        await advance();
        screen.sent();

        screen.chooseOther();
        expect(screen.stands()).toBe(`${type} looked for without driver`);
        await advance(1000);
        expect(screen.sent()).toEqual(kind.finding);
        expect(screen.stands()).toBe(`${type} there with driver`);
      });

      it('stays where another method is chosen and taken back in one turn', async () => {
        await screen.open(kind.there());
        await advance(1000);
        screen.sent();
        screen.told.length = 0;

        screen.chooseOther();
        screen.chooseOther();
        expect(screen.stands()).toBe(`${type} there with driver`);
        await advance(1000);
        expect(screen.sent()).toEqual([]);
        expect(screen.told).toEqual([]);
      });
    });
  }

  it('is looked for in the same turn in which the method of another machine is chosen', async () => {
    await screen.open(aMeticulous(), new Move2Stub());
    await advance(1000);
    screen.sent();

    screen.chooseOther();
    expect(screen.stands()).toBe('MOVE2 looked for without driver');
    await advance(1000);
    expect(screen.sent()).toEqual([
      CLOSES_SOCKET,
      ...MACHINE_KINDS['Move 2'].finding,
    ]);
    expect(screen.stands()).toBe('MOVE2 there with driver');
    expect(screen.told.slice(2)).toEqual([
      'goes, MOVE2 looked for without driver',
      'comes, MOVE2 looked for without driver',
      'ready, MOVE2 there with driver',
    ]);
  });

  describe('that answers late', () => {
    const late = () => Object.assign(new XeniaStub(), { answersAfter: 3000 });

    it('counts as connected only once it has told its scripts, too', async () => {
      await screen.open(late());
      await advance(3500);
      expect(screen.stands()).toBe('XENIA looked for with driver');

      await advance(3000);
      expect(screen.stands()).toBe('XENIA there with driver');
    });

    for (const [when, asked] of [
      ['after another method was chosen', 1000],
      ['after another method was chosen while it told its scripts', 4000],
    ] as const) {
      it(`is none of the next method when that comes ${when}`, async () => {
        await screen.open(late(), aMeticulous());
        await advance(asked);
        screen.chooseOther();
        await advance(1000);
        screen.told.length = 0;

        await advance(5000);
        expect(screen.stands()).toBe('METICULOUS there with driver');
        expect(screen.told).toEqual([]);
      });
    }

    it('is looked for until the last search is over where its method comes back meanwhile', async () => {
      await screen.open(late());
      await advance(1000);
      screen.chooseOther();
      await advance(1000);
      screen.chooseOther();

      await advance(1500);
      expect(screen.stands()).toBe('XENIA looked for without driver');
      await advance(5000);
      expect(screen.stands()).toBe('XENIA there with driver');
      expect(screen.told.map((moment) => moment.split(',')[0])).toEqual([
        'goes',
        'comes',
        'ready',
      ]);
    });

    it('is asked for nothing more once the screen has ended', async () => {
      await screen.open(late());
      await advance(1000);
      screen.end();
      screen.sent();

      await advance(5000);
      expect(screen.sent()).toEqual([]);
      expect(screen.told).toEqual(['goes, XENIA looked for without driver']);
    });
  });

  it('is there as well where it does not tell what it has', async () => {
    logged = ['getScripts()', 'The machine does not tell what it has'];
    const machine = new XeniaStub();
    machine.silent.add(SCRIPTS);
    await screen.open(machine);
    await advance(1000);

    expect(screen.stands()).toBe('XENIA there with driver');
  });

  it('is away, and that is logged, where its driver breaks off the search', async () => {
    logged = ['The machine could not be connected Error: Bluetooth off'];
    await screen.open(new Move2Stub());
    spyOn(Move2Device.prototype, 'connect').and.throwError('Bluetooth off');
    await advance(1000);

    expect(screen.stands()).toBe('MOVE2 away without driver');
  });

  it('is none for a method without one, nor where none is chosen', async () => {
    await screen.open(undefined);
    await advance();
    expect(screen.stands()).toBe('none');

    screen.method.set(undefined);
    await advance();
    expect(screen.stands()).toBe('none');
    expect(screen.told).toEqual([]);
  });

  it('is away where nobody has entered its address yet, and looked for once that is stored and its method chosen again', async () => {
    const machine = new SanremoStub();
    const { url } = machine.connection;
    await screen.open(
      Object.assign(machine, {
        connection: { ...machine.connection, url: '' },
      }),
    );
    await advance();
    expect(screen.stands()).toBe('SANREMO_YOU away without driver');

    await screen.store({ url });
    screen.chooseOther();
    await advance();
    screen.chooseOther();
    await advance(1000);
    expect(screen.stands()).toBe('SANREMO_YOU there with driver');
  });

  it('is looked for as soon as its method has one', async () => {
    const machine = new SanremoStub();
    await screen.open(undefined);
    machine.install();
    await advance();

    await screen.store(machine.connection);
    await advance(1000);
    expect(screen.stands()).toBe('SANREMO_YOU there with driver');
  });

  it('is that of another screen where that has one open, and goes on for it', async () => {
    await screen.open(new SanremoStub());
    const leave = screen.around.shareMachine();
    await advance(1000);
    expect(screen.sent()).toEqual([OPENS_SOCKET, RUNTIME]);

    screen.end();
    await advance(1000);
    expect(screen.sent()).toEqual([]);
    leave();
    expect(screen.sent()).toEqual([CLOSES_SOCKET]);
  });

  describe('that is a Sanremo YOU says how long the coffee runs on', () => {
    const LAGS = {
      residualLagTime: 1.1,
      brewResidualLagTimeP2: 0.7,
      residualLagTimeP1: 0.4,
      residualLagTimeP2: 0.5,
    };
    const lags = () => {
      const { lag } = screen.machine.connection();
      return [lag('P1'), lag('P2'), lag('M'), lag('single')];
    };

    it('as it is set for a new brew', async () => {
      await screen.open(new SanremoStub({ stored: LAGS }));

      expect(lags()).toEqual([1.1, 0.7, 1.1, 1.1]);
    });

    it('as each program has learned it in the barista mode, and for a place as in a brew', async () => {
      await screen.open(
        new SanremoStub({ stored: LAGS }),
        undefined,
        BARISTA_SERIES,
      );

      expect(lags()).toEqual([0.4, 0.5, 0.9, 1.1]);
    });

    it('as it is stored by then, also for its driver', async () => {
      await screen.open(
        new SanremoStub({ stored: LAGS }),
        undefined,
        BARISTA_SERIES,
      );
      await advance(1000);
      screen.sent();

      await screen.store({ customParams: { ...LAGS, residualLagTimeP1: 0.8 } });
      expect(lags()[0]).toBe(0.8);
      const driver = screen.machine.connection().driver as SanremoYOUDevice;
      expect(driver.getResidualLagTimeByProgram(1)).toBe(0.8);
      // The connection is the same as before.
      expect(screen.sent()).toEqual([]);
    });
  });

  it('is left by its brews before it is let go: YOUmod hears then that the app holds its weight no more', async () => {
    await screen.open(
      new YoumodStub({ stored: { stopAtWeightP1: 36 } }),
      undefined,
      BARISTA_SERIES,
    );
    const { machine } = screen;
    const params = Object.assign(new SanremoYOUParams(), {
      selectedMode: SanremoYOUMode.LISTENING_AND_CONTROLLING,
      stopAtWeightP1: 36,
    });
    const link = new MachineLink(
      asksBrew({
        connection: machine.connection,
        choice: () => ({ type: PreparationDeviceType.SANREMO_YOU, params }),
        barista: () => true,
        hasWeighed: () => true,
      }),
      notedInto([]),
    );
    machine.moments$.subscribe(({ kind }) => {
      if (kind === 'ready') {
        link.listenBetweenShots();
      } else if (kind === 'goes') {
        link.leave();
      }
    });
    await advance(3000);
    const [holds] = teaDoses(HOLDS_TARGET);
    expect(screen.sent()).toEqual([RUNTIME, OPENS_SOCKET, holds]);

    screen.end();
    await advance(3000);
    const [letsGo] = teaDoses(HOLDS_NO_TARGET);
    expect(screen.sent()).toEqual([CLOSES_SOCKET, letsGo]);
    link.dispose();
  });

  it('is let go with the component that has asked for it', async () => {
    const stub = importedMachineStub('GAGGIMATE');
    await screen.open(undefined);
    stub.install();
    await screen.store(stub.connection);
    @Component({
      changeDetection: ChangeDetectionStrategy.OnPush,
      template: '',
    })
    class BrewScreenComponent {
      public readonly machine = inject(MachineConnections).of(screen.method);
    }
    const fixture = TestBed.createComponent(BrewScreenComponent);
    const told: string[] = [];
    fixture.componentInstance.machine.moments$.subscribe(({ kind }) =>
      told.push(kind),
    );
    await advance(1000);
    expect(told).toEqual(['comes', 'ready']);

    fixture.destroy();
    expect(told).toEqual(['comes', 'ready', 'goes']);
  });
});
