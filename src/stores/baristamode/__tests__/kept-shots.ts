import { TestBed } from '@angular/core/testing';

import {
  BaristaSetup,
  OpenBarista,
} from '../../../brew-session/__tests__/barista-mode';
import { inNumbers } from '../../../brew-session/__tests__/brew-in-numbers';
import { ENDS_WHEN_DRY } from '../../../brew-session/__tests__/brew-session-driver';
import fastShot from '../../../brew-session/__tests__/recordings/fast-shot.json';
import stopAtWeight from '../../../brew-session/__tests__/recordings/stop-at-weight.json';
import { SCALE_TIMER_COMMAND } from '../../../classes/devices/bluetoothDevice';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { IBaristamodeBrew } from '../../../interfaces/brew/iBaristamodeBrew';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { UIAlert } from '../../../services/uiAlert';
import { PreparationCommands } from '../../preparations/preparation-commands';

/** What the shots of the barista mode differ in. */
type ShotValues = Pick<
  IBaristamodeBrew,
  | 'pressure_profile'
  | 'brew_time'
  | 'brew_beverage_quantity'
  | 'desired_beverage_quantity'
  | 'stopped_by_weight'
  | 'water_volume_intake'
> &
  Partial<Pick<IBaristamodeBrew, 'brew_time_milliseconds'>>;

/** All that is left of a shot of the barista mode. */
interface Kept {
  /** Undefined where nothing of it could be stored. */
  readonly values: ShotValues | undefined;
  /** Seconds from the button at the machine until the time that it is stored with. */
  readonly storedAfter: number;
  /** Series of its file, as inNumbers() gives them; undefined where there is no file. */
  readonly graph: Readonly<Record<string, [count: number, sum: number]>>;
  /** What is new in the settings of the machine, as the lag that a program has learned. */
  readonly atMachine?: Readonly<Record<string, number>>;
  /** Visualizer gets it. */
  readonly isSent?: boolean;
  /** What the user is told about the storing. */
  readonly told?: readonly string[];
}

/** A whole shot of the barista mode, with what has to be left of it. */
export interface KeptShot extends Kept {
  readonly title: string;
  /** Where the page of today keeps other values of the shot: what it does, and which they are. */
  readonly today?: Pick<Kept, 'values'> &
    Partial<Pick<Kept, 'storedAfter'>> & { readonly instead: string };
  /** What is different from a page that stops P1 at 36 g. */
  readonly setup?: BaristaSetup;
  /** From the button at the machine until all of it is kept. */
  readonly act: (barista: OpenBarista) => Promise<void>;
}

const SENDS_SHOTS: Partial<ISettings> = {
  ...ENDS_WHEN_DRY,
  visualizer_active: true,
  visualizer_upload_automatic: true,
};
const NOT_SAVED = 'STORAGE_SAVE_FAILED';
const GRAPH_NOT_SAVED = 'BARISTAMODE_SHOT_GRAPH_NOT_SAVED';

/** Of a short shot of P1 that the app has stopped at 36 g. */
const STOPPED_BY_APP: Kept = {
  values: {
    pressure_profile: 'P1',
    brew_time: 10,
    brew_beverage_quantity: 35.7,
    desired_beverage_quantity: 36,
    stopped_by_weight: true,
    water_volume_intake: 17,
  },
  storedAfter: 10,
  graph: { weight: [108, 157665.7], pressure: [108, 37891.5] },
  atMachine: { residualLagTimeP1: 0.85 },
};

/** Of the same with the manual program, which has no weight to stop at. */
const STOPPED_BY_HAND: Kept = {
  values: {
    pressure_profile: 'M',
    brew_time: 10,
    brew_beverage_quantity: 35.7,
    desired_beverage_quantity: 0,
    stopped_by_weight: false,
    water_volume_intake: 14.8,
  },
  storedAfter: 10,
  graph: { weight: [108, 157665.7], pressure: [108, 30682.5] },
};

/** Of twenty seconds without a scale, which the machine has ended. */
const NOT_WEIGHED: Kept = {
  values: {
    pressure_profile: 'P1',
    brew_time: 20,
    brew_beverage_quantity: 0,
    desired_beverage_quantity: 36,
    stopped_by_weight: false,
    water_volume_intake: 44,
  },
  storedAfter: 20,
  graph: { pressure: [201, 181261.5], water: [201, 561603] },
};

export const KEPT_SHOTS: readonly KeptShot[] = [
  {
    title:
      'keeps a shot that its weight has stopped, and the lag that its program learns from it',
    setup: { stored: { stopAtWeightP1: 20, stopAtWeightP2: 36 } },
    act: ({ pull }) => pull(2, stopAtWeight),
    values: {
      pressure_profile: 'P2',
      brew_time: 37,
      brew_beverage_quantity: 35.9,
      desired_beverage_quantity: 36,
      stopped_by_weight: true,
      water_volume_intake: 78.5,
    },
    storedAfter: 37,
    graph: { weight: [377, 1532355.4], pressure: [376, 517222.5] },
    atMachine: { residualLagTimeP2: 0.85 },
  },
  {
    ...STOPPED_BY_APP,
    title: 'keeps the milliseconds of a shot where the settings count them',
    setup: { settings: { ...ENDS_WHEN_DRY, brew_milliseconds: true } },
    act: ({ pull }) => pull(1, fastShot),
    values: { ...STOPPED_BY_APP.values, brew_time_milliseconds: 726 },
  },
  {
    ...STOPPED_BY_HAND,
    title: 'keeps a shot of a program without a weight',
    act: ({ pull }) => pull(4, fastShot, 8300),
  },
  {
    title: 'keeps a shot that its machine has ended short of the weight',
    setup: { stored: { stopAtWeightP1: 60 } },
    act: ({ pull }) => pull(1, stopAtWeight, 33_000),
    values: {
      pressure_profile: 'P1',
      brew_time: 37,
      brew_beverage_quantity: 35.9,
      desired_beverage_quantity: 60,
      stopped_by_weight: false,
      water_volume_intake: 76.3,
    },
    storedAfter: 37,
    graph: { weight: [377, 1532355.4], pressure: [376, 490087.5] },
  },
  {
    title: 'keeps a shot that the button of the scale has stopped',
    act: async ({ driver, machine, scale }) => {
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 20_000 });
      scale.pressButton(SCALE_TIMER_COMMAND.STOP);
      await driver.wait(5000);
    },
    values: {
      pressure_profile: 'P1',
      brew_time: 19,
      brew_beverage_quantity: 12.3,
      desired_beverage_quantity: 36,
      stopped_by_weight: false,
      water_volume_intake: 44,
    },
    storedAfter: 20,
    graph: { weight: [199, 105516.3], pressure: [199, 177652.5] },
  },
  {
    title: 'keeps the weight of both cups of a shot where one is on the scale',
    setup: {
      stored: { stopAtWeightP2: 60 },
      settings: {
        ...ENDS_WHEN_DRY,
        bluetooth_scale_espresso_just_one_cup: true,
      },
    },
    act: async ({ driver, pull }) => {
      await driver.barista.weighOneOfTwoCups();
      await pull(2, stopAtWeight);
    },
    values: {
      pressure_profile: 'P2',
      brew_time: 37,
      brew_beverage_quantity: 71.8,
      desired_beverage_quantity: 60,
      stopped_by_weight: true,
      water_volume_intake: 70.3,
    },
    storedAfter: 37,
    graph: { weight: [379, 3119063.4], pressure: [378, 421291.5] },
    atMachine: { residualLagTimeP2: 2 },
  },
  {
    title:
      'keeps the last weight that came of a shot whose scale was gone by its end',
    act: async ({ driver, machine }) => {
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.disconnectScale();
      await driver.wait(20_000);
      machine.endShot();
      await driver.wait(3000);
    },
    values: {
      pressure_profile: 'P1',
      brew_time: 39,
      brew_beverage_quantity: 12.3,
      desired_beverage_quantity: 36,
      stopped_by_weight: false,
      water_volume_intake: 93.5,
    },
    storedAfter: 40,
    graph: { weight: [199, 105516.3], pressure: [399, 716752.5] },
  },
  {
    ...NOT_WEIGHED,
    title: 'keeps a shot that nobody has weighed',
    setup: { scale: null },
    act: async ({ driver, machine }) => {
      machine.pressProgram(1);
      await driver.wait(20_000);
      machine.endShot();
      await driver.wait(3000);
    },
  },
  {
    ...NOT_WEIGHED,
    title:
      'keeps the water that the machine tells with the end of a shot, which its graph lacks',
    setup: { scale: null },
    act: async ({ driver, machine }) => {
      machine.pressProgram(1);
      await driver.wait(20_000);
      // In tenths: 0.8 ml more than it has told while the shot ran.
      Object.assign(machine, { volume: 448 });
      machine.endShot();
      await driver.wait(3000);
    },
    values: { ...NOT_WEIGHED.values, water_volume_intake: 44.8 },
  },
  {
    ...STOPPED_BY_APP,
    title: 'keeps a shot and sends it to Visualizer',
    setup: { settings: SENDS_SHOTS },
    act: ({ pull }) => pull(1, fastShot),
    isSent: true,
  },
  {
    ...STOPPED_BY_HAND,
    title:
      'keeps a shot also when it is left right after its end, while the phone still stores it',
    act: async ({ driver, machine }) => {
      driver.storeSlowly(1500);
      machine.pressProgram(4);
      await driver.play(fastShot, { to: 8300 });
      machine.endShot();
      await driver.play(fastShot, { from: 8300 });
      await driver.leave();
      await driver.wait(10_000);
    },
  },
  {
    ...STOPPED_BY_APP,
    title:
      'keeps a shot also when it is left right after its end, while the phone still stores its lag',
    today: {
      instead: 'it has the time at which its lag was stored',
      values: STOPPED_BY_APP.values,
      storedAfter: STOPPED_BY_APP.storedAfter + 2,
    },
    act: async ({ driver, machine }) => {
      driver.storeSlowly(1500);
      machine.pressProgram(1);
      await driver.play(fastShot);
      await driver.leave();
      await driver.wait(10_000);
    },
  },
  {
    ...STOPPED_BY_APP,
    title:
      'keeps a shot also while nobody has closed the message that its lag could not be stored',
    today: {
      instead: 'it is stored only once somebody has closed the message',
      values: undefined,
    },
    act: async ({ pull }) => {
      spyOn(
        TestBed.inject(PreparationCommands),
        'saveConnectedDevice',
      ).and.resolveTo(false);
      spyOn(TestBed.inject(UIAlert), 'showMessage').and.returnValue(
        new Promise(() => undefined),
      );
      await pull(1, fastShot);
    },
    atMachine: {},
  },
  {
    ...STOPPED_BY_APP,
    title:
      'keeps the weight that was to stop a shot, not the one typed meanwhile for the next',
    today: {
      instead: 'it counts as one that has missed the new weight',
      values: { ...STOPPED_BY_APP.values, desired_beverage_quantity: 40 },
    },
    act: async ({ driver, machine }) => {
      machine.pressProgram(1);
      await driver.play(fastShot, { to: 5000 });
      await driver.barista.typeWeight('P1', 40);
      await driver.play(fastShot, { from: 5000 });
      await driver.wait(3000);
    },
    atMachine: { ...STOPPED_BY_APP.atMachine, stopAtWeightP1: 40 },
  },
  {
    ...STOPPED_BY_APP,
    title:
      'keeps a shot without its graph where that finds no room, says so and does not send it',
    setup: {
      settings: SENDS_SHOTS,
      unseen: [jasmine.stringContaining('flow profile of the shot')],
    },
    act: async ({ driver, pull }) => {
      driver.failStoring('graphs');
      await pull(1, fastShot);
    },
    graph: undefined,
    told: [GRAPH_NOT_SAVED],
  },
  {
    ...STOPPED_BY_APP,
    title: 'keeps the lag alone of a shot that finds no room, and says so',
    setup: {
      settings: SENDS_SHOTS,
      unseen: [
        jasmine.stringContaining('write failed'),
        jasmine.stringContaining('BARISTAMODE_BREWS - 1 entries'),
      ],
    },
    act: async ({ driver, pull }) => {
      driver.failStoring('shots');
      await pull(1, fastShot);
      await driver.waitForMessage(NOT_SAVED);
    },
    values: undefined,
    told: [NOT_SAVED],
  },
];

/** The entry of the shot with every field that the storage holds. */
function entryOf(
  { values, graph, storedAfter }: Kept,
  uuid: string,
  begun: number,
) {
  return {
    ...values,
    brew_time_milliseconds: values.brew_time_milliseconds ?? 0,
    // Known wrong, as the machine tells what it brews with: 'is stored with the temperature the
    // machine brewed with' in barista-shot-end.characterization.spec.ts.
    brew_temperature: 0,
    // The barista mode takes nothing of these.
    coffee_first_drip_time: 0,
    coffee_first_drip_time_milliseconds: 0,
    coffee_blooming_time: 0,
    coffee_blooming_time_milliseconds: 0,
    brew_beverage_quantity_type: 'GR' as BREW_QUANTITY_TYPES_ENUM,
    method_of_preparation: 'method',
    customInformation: { visualizer_id: '' },
    flow_profile: graph ? `baristamode/${uuid}_flow_profile.json` : '',
    config: jasmine.objectContaining({
      uuid: jasmine.stringMatching(/.+/),
      unix_timestamp: begun + storedAfter,
    }),
  };
}

/** Pulls the shot and compares all that is left of it, field by field. */
export async function expectKept(
  barista: OpenBarista,
  shot: KeptShot,
): Promise<void> {
  const begun = Math.floor(Date.now() / 1000);
  await shot.act(barista);

  const { shots, machine, uploads, messages } = barista.driver.result();
  const [uuid] = shots.map(({ brew }) => brew.config.uuid);
  const { values, graph, isSent = false, told = [], setup } = shot;
  expect({
    entries: shots.map(({ brew }) => brew),
    graphs: shots.map(({ flow }) => flow && inNumbers(flow)),
    machine,
    uploads,
    told: messages.filter((key) => [NOT_SAVED, GRAPH_NOT_SAVED].includes(key)),
  }).toEqual({
    entries: values ? [entryOf(shot, uuid, begun)] : [],
    graphs: values ? [graph && jasmine.objectContaining(graph)] : [],
    machine: {
      ...(setup?.stored ?? { stopAtWeightP1: 36 }),
      ...shot.atMachine,
    },
    uploads: isSent ? [uuid] : [],
    told: [...told],
  });
}
