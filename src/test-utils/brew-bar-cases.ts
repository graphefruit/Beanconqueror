import type { BrewAction, BrewState, Shot } from '../brew-session/brew-session';
import { PreparationDeviceType } from '../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { BrewBarButtons } from '../interfaces/brew/brew-bar';
import type { BrewBarFacts } from '../stores/brews/brew-bar-rules';
import { sanremoStartLabel } from '../stores/brews/sanremo-brew-rules';
import { sourcesWith } from './sources-with';

/** What a brew session tells at a moment of a brew, and the bar for it. */
export interface BrewBarCase {
  readonly name: string;
  readonly state: BrewState;
  /** As the session offers them, so also what the bar leaves to the menu of the form. */
  readonly offers: readonly BrewAction[];
  readonly facts: BrewBarFacts;
  readonly bar: BrewBarButtons;
}

const NO_DEVICE: BrewBarFacts = {
  sources: sourcesWith({}),
  busy: null,
  marks: {},
  canTare: false,
  importOffered: false,
};
const WITH_SCALE: BrewBarFacts = {
  ...NO_DEVICE,
  sources: sourcesWith({ scale: true }),
  canTare: true,
};
const SCALE_AWAY: BrewBarFacts = {
  ...WITH_SCALE,
  sources: sourcesWith({ scale: true }, { scale: false }),
};
const POUR_OVER: BrewBarFacts = {
  ...WITH_SCALE,
  sources: sourcesWith({ scale: true, espresso: false }),
};
const POUR_OVER_BY_HAND: BrewBarFacts = {
  ...NO_DEVICE,
  sources: sourcesWith({ espresso: false }),
};

const BEFORE = { phase: 'before' } as const;
const STARTING = { phase: 'starting' } as const;
const RUNNING = {
  phase: 'running',
  startedBy: 'button',
  weightIgnored: false,
} as const;
const doneBy = (stoppedBy: Shot['stoppedBy']): BrewState => ({
  phase: 'done',
  shot: {
    measured: {},
    flow: undefined,
    averageFlow: 0,
    stoppedBy,
    machineNotes: [],
  },
});

const START_P1 = sanremoStartLabel(
  SanremoYOUMode.PROFILE_P1_CONTROLLING,
  undefined,
  undefined,
);

export const BREW_BAR_CASES: readonly BrewBarCase[] = [
  {
    name: 'before the start, without a device',
    state: BEFORE,
    offers: ['start', 'reset'],
    facts: NO_DEVICE,
    bar: { phase: 'before', side: [], main: 'start' },
  },
  {
    name: 'before the start, with a scale',
    state: BEFORE,
    offers: ['start', 'tare', 'reset'],
    facts: WITH_SCALE,
    bar: { phase: 'before', side: ['tare'], main: 'start' },
  },
  {
    name: 'before the start of a program of the machine',
    state: BEFORE,
    offers: ['start', 'tare', 'reset'],
    facts: { ...WITH_SCALE, startLabel: START_P1 },
    bar: {
      phase: 'before',
      side: ['tare'],
      main: 'start',
      mainLabel: START_P1,
    },
  },
  {
    name: 'before a shot that is started at the machine',
    state: BEFORE,
    offers: ['waitForMachine', 'reset'],
    facts: {
      ...NO_DEVICE,
      sources: sourcesWith({ machine: PreparationDeviceType.METICULOUS }),
      machine: 'Meticulous',
    },
    bar: {
      phase: 'before',
      side: [],
      main: 'waitForMachine',
      mainLabel: { params: { machine: 'Meticulous' } },
    },
  },
  {
    name: 'before the start, where the first weight can start the brew',
    state: BEFORE,
    offers: ['start', 'waitForScale', 'tare', 'reset'],
    facts: { ...WITH_SCALE, startLabel: START_P1 },
    bar: { phase: 'before', side: ['tare'], main: 'waitForScale' },
  },
  {
    name: 'before the start at a machine whose shots are imported',
    state: BEFORE,
    offers: ['start', 'tare', 'reset'],
    facts: { ...WITH_SCALE, importOffered: true },
    bar: { phase: 'before', side: ['tare', 'timer'], main: 'import' },
  },
  {
    name: 'the same where the first weight can start the brew',
    state: BEFORE,
    offers: ['start', 'waitForScale', 'tare', 'reset'],
    facts: { ...WITH_SCALE, importOffered: true },
    bar: { phase: 'before', side: ['tare', 'waitForScale'], main: 'import' },
  },
  {
    name: 'before the start, while the machine is looked for',
    state: BEFORE,
    offers: ['tare', 'reset'],
    facts: { ...WITH_SCALE, busy: { why: 'machine' } },
    bar: {
      phase: 'before',
      side: ['tare'],
      main: 'start',
      held: { why: 'machine' },
    },
  },
  {
    name: 'starting, through the delay',
    state: STARTING,
    offers: ['stopWaiting', 'reset'],
    facts: { ...WITH_SCALE, busy: { why: 'delay', secondsLeft: 3 } },
    bar: {
      phase: 'starting',
      side: ['stopWaiting'],
      main: 'start',
      held: { why: 'delay', secondsLeft: 3 },
    },
  },
  {
    name: 'starting, while the scale is tared',
    state: STARTING,
    offers: ['stopWaiting', 'reset'],
    facts: { ...WITH_SCALE, busy: { why: 'scale' } },
    bar: {
      phase: 'starting',
      side: ['stopWaiting'],
      main: 'start',
      held: { why: 'scale' },
    },
  },
  {
    name: 'starting, with a text of its own for the wait',
    state: STARTING,
    offers: ['stopWaiting', 'reset'],
    facts: { ...NO_DEVICE, busy: { why: 'machine', key: 'PLEASE_WAIT' } },
    bar: {
      phase: 'starting',
      side: ['stopWaiting'],
      main: 'start',
      held: { why: 'machine', key: 'PLEASE_WAIT' },
    },
  },
  {
    name: 'starting, with nothing said about the wait',
    state: STARTING,
    offers: ['stopWaiting', 'reset'],
    facts: NO_DEVICE,
    bar: {
      phase: 'starting',
      side: ['stopWaiting'],
      main: 'start',
      held: { why: 'start' },
    },
  },
  {
    name: 'waiting for the first weight',
    state: { phase: 'waiting', for: 'scale' },
    offers: ['startNow', 'stopWaiting', 'tare', 'reset'],
    facts: WITH_SCALE,
    bar: { phase: 'waiting', side: ['tare', 'stopWaiting'], main: 'startNow' },
  },
  {
    name: 'waiting for the report of the machine',
    state: { phase: 'waiting', for: 'machine' },
    offers: ['startNow', 'stopWaiting', 'reset'],
    facts: NO_DEVICE,
    bar: { phase: 'waiting', side: ['stopWaiting'], main: 'startNow' },
  },
  {
    name: 'in an espresso, its pre-infusion still open',
    state: RUNNING,
    offers: ['finish', 'tare', 'bloom', 'ignoreWeight', 'reset'],
    facts: WITH_SCALE,
    bar: {
      phase: 'running',
      side: ['tare', 'bloom'],
      main: 'finish',
      preinfusion: true,
    },
  },
  {
    name: 'in a pour over, both times still open',
    state: RUNNING,
    offers: ['finish', 'tare', 'bloom', 'firstDrip', 'ignoreWeight', 'reset'],
    facts: POUR_OVER,
    bar: { phase: 'running', side: ['tare', 'bloom'], main: 'finish' },
  },
  {
    name: 'in a pour over, once the bloom is over',
    state: RUNNING,
    offers: ['finish', 'tare', 'firstDrip', 'ignoreWeight', 'reset'],
    facts: { ...POUR_OVER, marks: { bloom: 45 } },
    bar: { phase: 'running', side: ['tare', 'drip'], main: 'finish' },
  },
  {
    name: 'in an espresso whose first drip the scale has seen',
    state: RUNNING,
    offers: ['finish', 'tare', 'ignoreWeight', 'reset'],
    facts: { ...WITH_SCALE, marks: { drip: 6.4 } },
    bar: {
      phase: 'running',
      side: ['tare', 'drip'],
      main: 'finish',
      times: { drip: '0:06' },
    },
  },
  {
    name: 'in a pour over with no field for the first drip, after its bloom',
    state: RUNNING,
    offers: ['finish', 'tare', 'ignoreWeight', 'reset'],
    facts: { ...POUR_OVER, marks: { bloom: 45 } },
    bar: {
      phase: 'running',
      side: ['tare', 'bloom'],
      main: 'finish',
      times: { bloom: '0:45' },
    },
  },
  {
    name: 'in an espresso whose first drip the scale is still to see',
    state: RUNNING,
    offers: ['finish', 'tare', 'ignoreWeight', 'reset'],
    facts: { ...WITH_SCALE, marks: { bloom: undefined, drip: undefined } },
    bar: { phase: 'running', side: ['tare'], main: 'finish' },
  },
  {
    name: 'in a pour over without a scale, where both times have a place',
    state: RUNNING,
    offers: ['finish', 'bloom', 'firstDrip', 'reset'],
    facts: POUR_OVER_BY_HAND,
    bar: { phase: 'running', side: ['bloom', 'drip'], main: 'finish' },
  },
  {
    name: 'in an espresso without a scale, one of the two times set',
    state: RUNNING,
    offers: ['finish', 'firstDrip', 'reset'],
    facts: { ...NO_DEVICE, marks: { bloom: 9 } },
    bar: {
      phase: 'running',
      side: ['bloom', 'drip'],
      main: 'finish',
      times: { bloom: '0:09' },
      preinfusion: true,
    },
  },
  {
    name: 'in a pour over on a scale that cannot be tared',
    state: RUNNING,
    offers: ['finish', 'bloom', 'firstDrip', 'ignoreWeight', 'reset'],
    facts: { ...POUR_OVER, canTare: false },
    bar: { phase: 'running', side: ['bloom', 'drip'], main: 'finish' },
  },
  {
    name: 'in a brew whose scale is away',
    state: RUNNING,
    offers: ['finish', 'reset'],
    facts: { ...SCALE_AWAY, marks: { drip: 6 } },
    bar: {
      phase: 'running',
      side: ['tare', 'drip'],
      main: 'finish',
      blocked: ['tare'],
      times: { drip: '0:06' },
    },
  },
  {
    name: 'in a brew whose scale is away and cannot be tared anyway',
    state: RUNNING,
    offers: ['finish', 'reset'],
    facts: { ...SCALE_AWAY, canTare: false },
    bar: { phase: 'running', side: [], main: 'finish' },
  },
  {
    name: 'after the brew',
    state: doneBy('button'),
    offers: ['resume', 'tare', 'reset'],
    facts: { ...WITH_SCALE, marks: { drip: 6 } },
    bar: { phase: 'done', side: ['tare', 'resume'], main: 'save' },
  },
  {
    name: 'after the brew, its scale away',
    state: doneBy('flowEnded'),
    offers: ['resume', 'reset'],
    facts: SCALE_AWAY,
    bar: {
      phase: 'done',
      side: ['tare', 'resume'],
      main: 'save',
      blocked: ['tare'],
    },
  },
  {
    name: 'a brew that is brought back and cannot go on',
    state: doneBy('button'),
    offers: ['tare', 'reset'],
    facts: WITH_SCALE,
    bar: { phase: 'done', side: ['tare'], main: 'save' },
  },
  {
    name: 'a stored brew',
    state: doneBy(null),
    offers: ['start', 'tare', 'reset'],
    facts: WITH_SCALE,
    bar: { phase: 'done', side: [], main: 'save' },
  },
  {
    name: 'an imported shot',
    state: doneBy(null),
    offers: ['start', 'waitForScale', 'tare', 'reset'],
    facts: { ...WITH_SCALE, importOffered: true },
    bar: { phase: 'done', side: [], main: 'save' },
  },
];
