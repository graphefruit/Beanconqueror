import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import {
  aMeticulous,
  CLOSES_SOCKET,
  LISTS_PROFILES,
  MachineStub,
  MeticulousStub,
  OPENS_SOCKET,
  SanremoStub,
} from './machine-stubs';
import { MOVE2, Move2Stub } from './move2-stub';
import { importedMachineStub } from './silent-machine-stubs';
import { OVERVIEW, SCRIPTS, XeniaStub } from './xenia-stub';
import { YoumodStub } from './youmod-stub';

/** On the wire of a Move 2, see tapWire(). */
export const CONNECTS = 'connect';
export const DISCONNECTS = 'disconnect';
/** The first thing that a Sanremo YOU is asked. */
export const RUNTIME = 'GET /api/runtime';
const PLEASE_WAIT = 'PLEASE_WAIT';
/** The key of a text about a kind of machine. */
export const textOf = (type: string, what: string) =>
  `PREPARATION_DEVICE.TYPE_${type}.${what}`;
const notThere = (type: string) =>
  textOf(type, 'ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED');

/** What the app sends each kind of machine to find it and to let it go, and what it says meanwhile. */
export interface MachineKind {
  readonly there: () => MachineStub;
  /** One that does not answer until it comes back. */
  readonly away: () => MachineStub & { comeBack(): void };
  /** What goes over the wire until it is found, and what as it is let go. */
  readonly finding: readonly string[];
  readonly lettingGo: readonly string[];
  /** What it is asked in vain, and what its driver logs then. */
  readonly inVain: readonly string[];
  readonly logged: readonly string[];
  readonly said: string;
  /** What covers the form meanwhile. */
  readonly covers: readonly string[];
}

/** One that nobody reaches over HTTP until it comes back. */
const outOfReach = <T extends MachineStub & { unreachable: boolean }>(
  machine: T,
) =>
  Object.assign(machine, {
    unreachable: true,
    comeBack: () => (machine.unreachable = false),
  });

const sanremo = (
  stub: typeof SanremoStub,
  mode: SanremoYOUMode,
): MachineKind => ({
  there: () => new stub({ mode, place: 12 }),
  away: () => outOfReach(new stub({ mode, place: 12 })),
  finding: [RUNTIME],
  lettingGo: [],
  inVain: [RUNTIME],
  logged: ['SanremoYOUDevice: Error in deviceConnected()'],
  said: notThere('SANREMO_YOU'),
  covers: [PLEASE_WAIT],
});

const imported = (
  type: 'GAGGIMATE' | 'GAGGIUINO',
  path: string,
): MachineKind => ({
  there: () => importedMachineStub(type),
  away: () => outOfReach(importedMachineStub(type)),
  finding: [path],
  lettingGo: [],
  inVain: [path],
  logged: ['evice: Error in '],
  said: notThere(type),
  covers: [PLEASE_WAIT],
});

/** All that a method can have, a Sanremo YOU with both of its firmwares. */
export const MACHINE_KINDS: Readonly<Record<string, MachineKind>> = {
  Xenia: {
    there: () => new XeniaStub(),
    away: () => {
      const machine = new XeniaStub();
      machine.silent.add(OVERVIEW);
      return Object.assign(machine, {
        comeBack: () => machine.silent.delete(OVERVIEW),
      });
    },
    finding: [`GET ${OVERVIEW}`, `GET ${SCRIPTS}`],
    lettingGo: [],
    inVain: [`GET ${OVERVIEW}`],
    logged: ['Error in getOverview()', 'Error in deviceConnected()'],
    said: notThere('XENIA'),
    covers: [
      textOf('XENIA', 'CHECKING_CONNECTION_TO_PORTAFILTER'),
      textOf('XENIA', 'GRABING_SCRIPTS'),
    ],
  },
  Meticulous: {
    there: () => aMeticulous(),
    away: () =>
      new MeticulousStub({ profiles: { a: 'Profile' }, unreachable: true }),
    finding: [OPENS_SOCKET, LISTS_PROFILES],
    lettingGo: [CLOSES_SOCKET],
    inVain: [OPENS_SOCKET, CLOSES_SOCKET],
    logged: [],
    said: notThere('METICULOUS'),
    covers: [],
  },
  'Sanremo YOU': sanremo(SanremoStub, SanremoYOUMode.PROFILE_P1_CONTROLLING),
  'Sanremo YOU with YOUmod': sanremo(
    YoumodStub,
    SanremoYOUMode.SLOT_CONTROLLING,
  ),
  'Move 2': {
    there: () => new Move2Stub(),
    away: () => {
      const machine = new Move2Stub();
      machine.goAway();
      return machine;
    },
    finding: [CONNECTS, MOVE2.OVERWRITE_SHOT_TIME],
    lettingGo: [MOVE2.LEAVE_SHOT_TIME, DISCONNECTS],
    // Each try is given up after five seconds, and at the end the machine as well.
    inVain: [CONNECTS, DISCONNECTS, CONNECTS, DISCONNECTS, DISCONNECTS],
    logged: [],
    said: notThere('MOVE2'),
    covers: [textOf('MOVE2', 'TRYING_ESTABLISHING_CONNECTION')],
  },
  Gaggiuino: imported('GAGGIUINO', 'GET /api/system/status'),
  GaggiMate: imported('GAGGIMATE', 'GET /api/status'),
};
