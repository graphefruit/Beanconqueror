import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import {
  BrewSessionDriver,
  brewSessionDriver,
  BrewSetup,
  ENDS_WHEN_DRY,
  Recording,
} from './brew-session-driver';
import { SanremoStub } from './machine-stubs';
import { RecordedScale } from './recorded-devices';

/** What is different from a page on a machine and a scale, where P1 stops at 36 g and a shot ends once it is dry. */
export interface BaristaSetup extends Pick<BrewSetup, 'settings' | 'pressure'> {
  /** What the app keeps of the machine: the weights and the lags of its programs. */
  readonly stored?: Record<string, unknown>;
  /** `null` where none is connected. */
  readonly scale?: RecordedScale | null;
  /** The machine does not answer when the page opens. */
  readonly machineAway?: boolean;
  /** What goes wrong without a word to the user, where the spec is about that. */
  readonly unseen?: readonly (string | jasmine.AsymmetricMatcher<string>)[];
}

export interface OpenBarista {
  readonly driver: BrewSessionDriver;
  readonly machine: SanremoStub;
  readonly scale: RecordedScale;
  /**
   * A whole shot: someone presses the button of the program at the machine,
   * the coffee runs as recorded, and three seconds later the page is ready
   * for the next one. `endsAt`: when the machine ends it by itself.
   */
  readonly pull: (
    program: 1 | 2 | 3 | 4,
    recording: Recording,
    endsAt?: number,
  ) => Promise<void>;
}

/**
 * Opens the page of the barista mode in the specs of the surrounding describe.
 * Each of them also fails when something went wrong without a word to the
 * user, or still goes on a few seconds after the page was left.
 */
export function useBaristaMode(): (
  setup?: BaristaSetup,
) => Promise<OpenBarista> {
  let driver: BrewSessionDriver;
  let unseen: BaristaSetup['unseen'];

  beforeEach(() => {
    driver = brewSessionDriver();
    unseen = [];
  });

  afterEach(async () => {
    expect(await driver.close())
      .withContext('gone wrong unseen, or still going on')
      .toEqual([...unseen]);
  });

  return async ({
    stored = { stopAtWeightP1: 36 },
    scale = new RecordedScale(),
    settings = ENDS_WHEN_DRY,
    machineAway = false,
    pressure,
    ...expected
  } = {}) => {
    unseen = expected.unseen ?? [];
    const machine = new SanremoStub({ stored });
    machine.unreachable = machineAway;
    await driver.open({
      mode: 'barista',
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
      machine,
      scale: scale ?? undefined,
      pressure,
      settings,
    });
    const pull: OpenBarista['pull'] = async (
      program,
      recording,
      endsAt = 0,
    ) => {
      machine.pressProgram(program);
      if (endsAt > 0) {
        await driver.play(recording, { to: endsAt });
        machine.endShot();
      }
      await driver.play(recording, { from: endsAt });
      await driver.wait(3000);
    };
    return { driver, machine, scale, pull };
  };
}
