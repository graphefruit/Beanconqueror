import {
  ChangeDetectionStrategy,
  Component,
  inject,
  ViewContainerRef,
  type ComponentRef,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import Api from '@meticulous-home/espresso-api';

import { PreparationDeviceType } from '../../classes/preparationDevice';
import { Move2Device } from '../../classes/preparationDevice/move2/move2Device';
import type { PreparationDevice } from '../../classes/preparationDevice/preparationDevice';
import {
  SanremoYOUDevice,
  SanremoYOUParams,
} from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import type { XeniaDevice } from '../../classes/preparationDevice/xenia/xeniaDevice';
import { LocalNetworkAccess } from '../../services/local-network-access.service';
import { loadSanremoLibrary } from '../../stores/sanremo/profile-library';
import { SanremoProfileStore } from '../../stores/sanremo/sanremo-profile.store';
import { advance } from '../../test-utils/fake-clock';
import { BARISTA_SERIES } from '../brew-modes';
import { MachineConnections } from '../machine-connections.service';
import { MachineLink } from '../machine-link';
import { METHOD } from './brew-surroundings';
import { answerAt, jsonResponse } from './fake-network';
import { DISCONNECTS, MACHINE_KINDS, RUNTIME } from './machine-kinds';
import {
  aMeticulous,
  CLOSES_SOCKET,
  MeticulousStub,
  OPENS_SOCKET,
  SanremoStub,
  START_P1,
} from './machine-stubs';
import { Move2Stub } from './move2-stub';
import { ScreenWithMachine } from './screen-with-machine';
import { importedMachineStub } from './silent-machine-stubs';
import { asksBrew, notedInto, type ToldOfMachine } from './told-of-machine';
import { SCRIPTS, STOP_SCRIPT, XeniaStub } from './xenia-stub';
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

      describe('and was away', () => {
        let machine: ReturnType<typeof kind.away>;

        beforeEach(async () => {
          machine = kind.away();
          logged = kind.logged;
          await screen.open(machine);
          await advance(SEARCHED_MS);
          screen.sent();
        });

        it('is looked for again on request, and the brew has its driver from then on', async () => {
          machine.comeBack();
          screen.machine.connectAgain();
          expect(screen.stands()).toBe(
            `${type} away and looked for again with driver`,
          );

          await advance(2000);
          // The one of before is let go once more.
          const letGo = screen.sent().slice(0, -kind.finding.length);
          expect(letGo).toEqual(name === 'Move 2' ? [DISCONNECTS] : []);
          expect(screen.stands()).toBe(`${type} there with driver`);
          expect(screen.told).toEqual([
            `goes, ${type} away without driver`,
            `ready, ${type} there with driver`,
          ]);
        });

        it('is away again where that was in vain, though the brew keeps its driver', async () => {
          logged = [...kind.logged, ...kind.logged];
          screen.machine.connectAgain();
          await advance(SEARCHED_MS);

          expect(screen.stands()).toBe(`${type} away with driver`);
          expect(screen.told).toEqual([`goes, ${type} away without driver`]);
        });
      });
    });
  }

  it('is there as soon as the driver of a Move 2 has found it after all, which goes on trying after "Connect again"', async () => {
    const machine = new Move2Stub();
    machine.goAway();
    await screen.open(machine);
    await advance(SEARCHED_MS);
    screen.machine.connectAgain();
    await advance(SEARCHED_MS);
    expect(screen.stands()).toBe('MOVE2 away with driver');

    machine.comeBack();
    await advance(10_000);
    expect(screen.stands()).toBe('MOVE2 there with driver');
  });

  it('is found after all by a brew that has begun while it was looked for again in vain', async () => {
    const machine = new MeticulousStub({
      profiles: { a: 'Profile' },
      connectsAfter: SEARCHED_MS,
    });
    await screen.open(machine);
    await advance(SEARCHED_MS);
    screen.machine.connectAgain();
    await advance(5000);
    screen.sent();

    const told: ToldOfMachine = [];
    const link = new MachineLink(
      asksBrew({
        connection: screen.machine.connection,
        choice: () => ({
          type: PreparationDeviceType.METICULOUS,
          params: { chosenProfileId: 'a' },
        }),
      }),
      notedInto(told),
    );
    link.prepareStart('button');
    link.begin();
    machine.connectsAfter = 20;
    await advance(10_000);
    // The end of the search closes its socket, and the brew opens the next one.
    expect(screen.sent()).toEqual([CLOSES_SOCKET, OPENS_SOCKET]);
    expect(told.map(([kind]) => kind)).toContain('shotStarted');
    link.dispose();
  });

  it('is not looked for again as long as it is looked for', async () => {
    await screen.open(new XeniaStub());
    screen.machine.connectAgain();
    expect(screen.stands()).toBe('XENIA looked for without driver');

    await advance(1000);
    expect(screen.sent()).toEqual(MACHINE_KINDS.Xenia.finding);
  });

  it('is not looked for again once the screen has ended', async () => {
    await screen.open(new XeniaStub());
    await advance(1000);
    screen.end();
    screen.sent();

    screen.machine.connectAgain();
    await advance(1000);
    expect(screen.sent()).toEqual([]);
    expect(screen.machine.connection().driver).toBeUndefined();
  });

  describe('where the phone wants the user to allow the network first', () => {
    /** The questions, and the answer to the one that is open. */
    let asked: (readonly [url: string, ask: string])[];
    let answer: (isAllowed: boolean) => void;
    let isWanted: () => boolean;

    beforeEach(() => {
      asked = [];
      TestBed.overrideProvider(LocalNetworkAccess, {
        useValue: {
          allowedOrTold: (url: string, ask: string, wanted: () => boolean) => {
            asked.push([url, ask]);
            isWanted = wanted;
            return new Promise<boolean>((resolve) => (answer = resolve));
          },
        },
      });
    });

    it('is asked for nothing before that, and looked for after it', async () => {
      await screen.open(new XeniaStub());
      await advance(SEARCHED_MS);
      expect(asked).toEqual([[jasmine.stringMatching(/./), 'unasked']]);
      expect(screen.sent()).toEqual([]);
      expect(screen.stands()).toBe('XENIA looked for without driver');

      answer(true);
      await advance(1000);
      expect(screen.stands()).toBe('XENIA there with driver');
    });

    it('is away after a refusal, and asked for again with "Connect again"', async () => {
      await screen.open(new XeniaStub());
      await advance();
      answer(false);
      await advance(1000);
      expect(screen.stands()).toBe('XENIA away without driver');
      expect(screen.sent()).toEqual([]);

      screen.machine.connectAgain();
      expect(asked.map(([, ask]) => ask)).toEqual(['unasked', 'always']);
      answer(true);
      await advance(1000);
      expect(screen.stands()).toBe('XENIA there with driver');
    });

    it('is not looked for where another method was chosen by then', async () => {
      await screen.open(new XeniaStub());
      await advance();
      expect(isWanted()).toBeTrue();
      screen.chooseOther();
      await advance();
      expect(isWanted()).toBeFalse();

      answer(true);
      await advance(1000);
      expect(screen.sent()).toEqual([]);
      expect(screen.stands()).toBe('none');
    });

    it('is looked for without a question over Bluetooth', async () => {
      await screen.open(new Move2Stub());
      await advance(SEARCHED_MS);
      expect(asked).toEqual([]);
      expect(screen.stands()).toBe('MOVE2 there with driver');
    });
  });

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

  describe('that says nothing at all', () => {
    /** Long after nobody waits for it any more. */
    const LATE_MS = 45_000;
    const answers = { answersAfter: LATE_MS };

    for (const [name, machine, ends, sent] of [
      [
        'Xenia',
        () => Object.assign(new XeniaStub(), answers),
        10_000,
        MACHINE_KINDS.Xenia.inVain,
      ],
      [
        'Sanremo YOU',
        () => Object.assign(new SanremoStub(), answers),
        10_000,
        [RUNTIME],
      ],
      [
        'GaggiMate',
        () => Object.assign(importedMachineStub('GAGGIMATE'), answers),
        10_000,
        MACHINE_KINDS.GaggiMate.inVain,
      ],
      // Its socket would go on looking for it for 20 s.
      [
        'Meticulous',
        () =>
          new MeticulousStub({
            profiles: { a: 'Profile' },
            connectsAfter: LATE_MS,
          }),
        10_000,
        [OPENS_SOCKET, CLOSES_SOCKET],
      ],
      // Its driver needs that long for its two tries.
      [
        'Move 2',
        () => new Move2Stub({ foundAfter: LATE_MS }),
        40_000,
        [DISCONNECTS],
      ],
    ] as const) {
      it(`is away after ${ends / 1000} s, also where it answers after that: ${name}`, async () => {
        await screen.open(machine());
        await advance(ends - 100);
        expect(screen.stands()).toContain('looked for without driver');

        await advance(200);
        expect(screen.stands()).toContain('away without driver');
        expect(screen.sent()).toEqual(sent);
        await advance(LATE_MS);
        expect(screen.stands()).toContain('away without driver');
        expect(screen.sent()).toEqual([]);
        expect(screen.told).toEqual([]);
      });

      it(`is away ${ends / 1000} s after "Connect again" as well: ${name}`, async () => {
        await screen.open(machine());
        await advance(ends);
        await advance(LATE_MS);
        screen.sent();

        screen.machine.connectAgain();
        await advance(ends - 100);
        expect(screen.stands()).toContain('and looked for again with driver');
        await advance(200);
        expect(screen.stands()).toContain('away with driver');
        // Nobody goes on with that but the driver of a Move 2, which tells once it is there.
        expect(screen.sent()).toEqual(sent);
        await advance(LATE_MS);
        expect(screen.stands()).toContain(
          `${name === 'Move 2' ? 'there' : 'away'} with driver`,
        );
      });
    }

    it('is waited for no more as soon as the screen has ended', async () => {
      await screen.open(
        new MeticulousStub({
          profiles: { a: 'Profile' },
          connectsAfter: LATE_MS,
        }),
      );
      await advance(1000);
      screen.end();

      expect(screen.around.running()).toEqual([]);
    });
  });

  describe('that answers, but never tells what it has', () => {
    beforeEach(async () => {
      await screen.open(aMeticulous());
      (Api.prototype.listProfiles as jasmine.Spy).and.returnValue(
        new Promise(() => undefined),
      );
      await advance(9000);
      expect(screen.stands()).toBe('METICULOUS looked for with driver');
    });

    it('is there without it 10 s later', async () => {
      await advance(1500);

      expect(screen.stands()).toBe('METICULOUS there with driver');
      expect(screen.machine.names()).toBeUndefined();
    });

    it('is waited for no more as soon as the screen has ended', () => {
      screen.end();

      expect(screen.around.running()).toEqual([]);
    });
  });

  it('is there as well where it does not tell what it has', async () => {
    logged = ['getScripts()', 'The machine does not tell what it has'];
    const machine = new XeniaStub();
    machine.silent.add(SCRIPTS);
    await screen.open(machine);
    await advance(1000);

    expect(screen.stands()).toBe('XENIA there with driver');
    expect(screen.machine.names()).toBeUndefined();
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

  it('is away where nobody has entered its address yet, and looked for again at the one that is stored by then', async () => {
    const machine = new SanremoStub();
    const { url } = machine.connection;
    await screen.open(
      Object.assign(machine, {
        connection: { ...machine.connection, url: '' },
      }),
    );
    await advance();
    expect(screen.stands()).toBe('SANREMO_YOU away without driver');

    screen.machine.connectAgain();
    expect(screen.stands()).toBe('SANREMO_YOU away without driver');

    await screen.store({ url });
    screen.machine.connectAgain();
    await advance(1000);
    expect(screen.stands()).toBe('SANREMO_YOU there with driver');
  });

  for (const [name, machine, ask, asked] of [
    [
      'Xenia',
      () => new XeniaStub(),
      (driver: PreparationDevice) => (driver as XeniaDevice).stopScript(),
      STOP_SCRIPT,
    ],
    [
      'Sanremo YOU',
      () => new SanremoStub(),
      (driver: PreparationDevice) => (driver as SanremoYOUDevice).getDoses(),
      'GET /api/doses',
    ],
  ] as const) {
    it(`is asked where it was found, also once another address is stored, until it is looked for again: ${name}`, async () => {
      const ELSEWHERE = 'http://elsewhere.test';
      const askedElsewhere: string[] = [];
      await screen.open(machine());
      answerAt(ELSEWHERE, (path) => {
        askedElsewhere.push(path);
        return Promise.resolve(
          jsonResponse({
            MA_STATUS: 1,
            index_list: [3],
            title_list: ['Bloom'],
          }),
        );
      });
      await advance(1000);
      screen.sent();

      await screen.store({ url: ELSEWHERE });
      await ask(screen.machine.connection().driver);
      expect(screen.sent()).toEqual([asked]);
      expect(askedElsewhere).toEqual([]);

      screen.machine.connectAgain();
      await advance(1000);
      expect(screen.stands()).toContain('there with driver');
      expect(askedElsewhere).toHaveSize(MACHINE_KINDS[name].finding.length);
    });
  }

  it('is stopped with the lag that was stored while it was still looked for', async () => {
    await screen.open(Object.assign(new XeniaStub(), { answersAfter: 3000 }));
    await advance(1000);
    await screen.store({ customParams: { residualLagTime: 2.5 } });

    await advance(6000);
    expect(screen.stands()).toBe('XENIA there with driver');
    const driver = screen.machine.connection().driver as XeniaDevice;
    expect(driver.getResidualLagTime()).toBe(2.5);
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

  it('tells that it is switched off, as long as its method is chosen', async () => {
    const machine = Object.assign(new SanremoStub(), { isOff: true });
    await screen.open(machine);
    expect(screen.machine.isOff()).toBeFalse();
    await advance(1000);
    expect(screen.stands()).toBe('SANREMO_YOU there with driver');
    expect(screen.machine.isOff()).toBeTrue();

    screen.chooseOther();
    expect(screen.machine.isOff()).toBeFalse();
    screen.chooseOther();
    machine.isOff = false;
    screen.machine.connectAgain();
    await advance(1000);
    expect(screen.stands()).toBe('SANREMO_YOU there with driver');
    expect(screen.machine.isOff()).toBeFalse();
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

  describe('tells what can be chosen at it, each with its name', () => {
    const names = () => {
      const told = screen.machine.names();
      return told && Object.fromEntries(told);
    };

    it('as scripts, as soon as it counts as connected', async () => {
      const machine = new XeniaStub({ scripts: { 3: 'Bloom', 4: 'Turbo' } });
      await screen.open(Object.assign(machine, { answersAfter: 3000 }));
      await advance(5900);
      expect(names()).toBeUndefined();

      await advance(200);
      expect(screen.stands()).toBe('XENIA there with driver');
      expect(names()).toEqual({ 3: 'Bloom', 4: 'Turbo' });
    });

    it('as profiles, until another method is chosen', async () => {
      await screen.open(aMeticulous(), new Move2Stub());
      await advance(1000);
      expect(names()).toEqual({ a: 'Profile' });

      screen.chooseOther();
      expect(names()).toBeUndefined();
      await advance(1000);
      expect(names()).toBeUndefined();

      screen.chooseOther();
      expect(names()).toBeUndefined();
      await advance(1000);
      expect(names()).toEqual({ a: 'Profile' });
    });

    it('as places only where it has YOUmod', async () => {
      await screen.open(new SanremoStub());
      await advance(1000);
      expect(names()).toBeUndefined();
    });

    describe('as places with YOUmod', () => {
      const loadOnto = async (place: number, name: string) => {
        await TestBed.inject(SanremoProfileStore).writeRecord(() => ({
          record: {
            config: { uuid: '', unix_timestamp: 0 },
            kind: 'slot',
            machine: METHOD,
            slot: place - 1,
            state: 'sent',
            profile: 'own',
            name,
            data: '',
            at: 1,
          },
          remove: [],
        }));
        await advance();
      };

      /** With the first look at them the app loads the names of the built-in ones. */
      const lookForTheFirstTime = async () => {
        names();
        await loadSanremoLibrary();
        await advance();
      };

      beforeEach(async () => {
        await screen.open(new YoumodStub());
        await advance(1000);
      });

      it('that have their profiles from the factory, or from the app', async () => {
        await lookForTheFirstTime();
        expect(names()[1]).toBe('Damian LRv3');
        expect(names()[12]).toBeUndefined();

        await loadOnto(12, 'Turbo');
        expect(names()[12]).toBe('Turbo');
      });

      it('that stay known where its driver forgets its firmware, as it does with the end of a connection', async () => {
        await lookForTheFirstTime();
        const driver = screen.machine.connection().driver as SanremoYOUDevice;
        driver.disconnectSocket();

        expect(driver.isYoumodDetected()).toBeFalse();
        await loadOnto(1, 'Turbo');
        expect(names()[1]).toBe('Turbo');
        expect(names()[11]).toBe('Adaptive Ladder');
      });

      it('that are known also where nobody has looked at them until its driver has forgotten that', async () => {
        const driver = screen.machine.connection().driver as SanremoYOUDevice;
        driver.disconnectSocket();

        await lookForTheFirstTime();
        expect(names()[11]).toBe('Adaptive Ladder');
      });
    });
  });

  it('is left by a brew before it is let go: YOUmod hears that the app holds its weight no more', async () => {
    const machine = new YoumodStub({ stopAtWeight: 36 });
    await screen.open(machine);
    const { connection, moments$ } = screen.machine;
    const link = new MachineLink(
      asksBrew({
        connection,
        choice: () => ({
          type: PreparationDeviceType.SANREMO_YOU,
          params: Object.assign(new SanremoYOUParams(), machine.brewParams),
        }),
        hasWeighed: () => true,
      }),
      notedInto([]),
    );
    moments$.subscribe(({ kind }) => {
      if (kind === 'goes') {
        link.leave();
      }
    });
    await advance(1000);
    link.prepareStart('button');
    link.begin();
    await advance(5000);
    machine.endShot();
    await advance(3000);
    const [holds] = teaDoses(HOLDS_TARGET);
    expect(screen.sent()).toEqual([RUNTIME, OPENS_SOCKET, START_P1, holds]);

    screen.end();
    await advance(3000);
    const [letsGo] = teaDoses(HOLDS_NO_TARGET);
    expect(screen.sent()).toEqual([CLOSES_SOCKET, letsGo]);
    link.dispose();
  });

  describe('that a page has asked for', () => {
    @Component({
      changeDetection: ChangeDetectionStrategy.OnPush,
      template: '',
    })
    class BrewPageComponent {
      public readonly machine = inject(MachineConnections).of(screen.method);
    }
    /** Pages are put into the outlet of Ionic. */
    @Component({
      changeDetection: ChangeDetectionStrategy.OnPush,
      template: '',
    })
    class OutletComponent {
      public readonly place = inject(ViewContainerRef);
    }
    let page: ComponentRef<BrewPageComponent>;
    let told: string[];

    beforeEach(async () => {
      const stub = importedMachineStub('GAGGIMATE');
      await screen.open(undefined);
      stub.install();
      await screen.store(stub.connection);
      const { place } =
        TestBed.createComponent(OutletComponent).componentInstance;
      page = place.createComponent(BrewPageComponent);
      told = [];
      page.instance.machine.moments$.subscribe(({ kind }) => told.push(kind));
      await advance(1000);
      expect(told).toEqual(['comes', 'ready']);
    });

    it('is let go with that', () => {
      page.destroy();
      expect(told).toEqual(['comes', 'ready', 'goes']);
    });

    it('is let go with another method also while that is in the background, where Ionic lets it show no changes', async () => {
      page.changeDetectorRef.detach();
      screen.chooseOther();
      await advance(1000);

      expect(told).toEqual(['comes', 'ready', 'goes']);
    });
  });
});
